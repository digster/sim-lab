// Property tests of the transmissions (run by scripts/experiment-tests.sh):
// the shared files are the canonical copies; through a locked clutch the
// wheels get the engine's torque times the gear, final drive and
// efficiency; a clutch never carries more than its capacity, and the heat of
// an engagement is the kinetic energy lost; the engine stalls when the
// clutch is dropped at low revs and not at the launch speed; changing up at
// the limiter is quickest (the gears' curves never cross below it); the CVT
// holds the engine at peak power; and the launches' 0–100 km/h times.
import { readFileSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const { couple, Engine, RPM, converter } = await import(`${root}/shared/powertrain.ts`);
const { Run } = await import(`${root}/shared/run.ts`);
const { surface } = await import(`${root}/shared/tyre.ts`);
const manual = await import(`${root}/manual/model.ts`);
const cvt = await import(`${root}/cvt/model.ts`);
const make = {};
for (const m of ["manual", "automatic", "dual-clutch", "cvt", "electric"]) make[m] = (await import(`${root}/${m}/model.ts`)).make;

let failures = 0;
function check(ok, what) {
  if (!ok) {
    failures++;
    console.error("FAIL", what);
  }
}

// The shared copies are the canonical files.
for (const [file, home] of [
  ["tyre.ts", "tyres"],
  ["car.ts", "handling"],
]) {
  check(readFileSync(`${root}/shared/${file}`, "utf8") === readFileSync(`${root}/../${home}/shared/${file}`, "utf8"), `shared/${file} differs from experiments/${home}/shared/${file}`);
}

// Through a locked clutch, at a steady speed in fourth, the wheels get the
// engine's torque times the overall ratio and the efficiency.
{
  const t = new manual.Manual();
  t.reset(100 / 3.6);
  t.lever = 4;
  const r = manual.RATIOS[3] * manual.FINAL;
  t.engine.omega = t.wheels * r;
  let throttle = 0.3;
  for (let i = 0; i < 20000; i++) {
    const road = -(0.42 * (t.wheels * 0.31) ** 2 + 165) * 0.31 * (1 + 0.3 * Math.sin(i / 3000));
    t.step(0.001, { throttle, brake: 0, clutch: 0, gear: null }, road, 0);
    throttle = Math.max(0, Math.min(1, throttle + 0.0005 * (100 / 3.6 / 0.31 - t.wheels)));
  }
  const expected = t.clutchTorque * r * manual.EFFICIENCY;
  check(t.locked && Math.abs(t.wheelTorque - expected) < 1e-9, `wheel torque ${t.wheelTorque} = clutch torque × ${r} × ${manual.EFFICIENCY}`);
  const engineNet = t.engine.torque(throttle, 0.001);
  check(Math.abs(t.clutchTorque - engineNet) / Math.abs(engineNet) < 0.03, `steady: the clutch passes the engine's torque (${t.clutchTorque} vs ${engineNet})`);
}

// A clutch never carries more than its capacity, whatever the pedal does.
{
  const t = new manual.Manual();
  t.reset(0);
  let worst = 0;
  for (let i = 0; i < 30000; i++) {
    const pedal = 0.5 + 0.5 * Math.sin(i / 700) * Math.sin(i / 2300);
    t.step(0.001, { throttle: i % 5000 < 3000 ? 1 : 0, brake: 0, clutch: pedal, gear: 1 + Math.floor(i / 6000) }, -200 - 0.1 * t.wheels, 0);
    worst = Math.max(worst, Math.abs(t.clutchTorque) - manual.capacity(pedal));
  }
  check(worst < 1e-6, `clutch torque exceeded capacity by ${worst} N m`);
}

// The heat of an engagement: two free inertias joined by a slipping clutch
// lose ½ I1 I2 / (I1 + I2) Δω² of kinetic energy, all of it as heat.
for (const [i1, i2, w1, w2, cap] of [
  [0.18, 2.4, 400, 0, 300],
  [0.5, 0.5, 100, -50, 80],
  [0.18, 10, 600, 200, 400],
]) {
  let a = w1;
  let b = w2;
  let heat = 0;
  for (let k = 0; k < 200000; k++) {
    const res = couple(0.0001, { omega: a, inertia: i1, torque: 0 }, { omega: b, inertia: i2, torque: 0 }, [{ capacity: cap, ratio: 1 }]);
    a = res.driving;
    b = res.driven;
    heat += res.heat;
    if (res.locked === 0 && Math.abs(a - b) < 1e-9) break;
  }
  const expected = (0.5 * i1 * i2 * (w1 - w2) ** 2) / (i1 + i2);
  check(Math.abs(heat / expected - 1) < 0.005, `engagement heat ${heat.toFixed(1)} J, ½ I1 I2/(I1+I2) Δω² = ${expected.toFixed(1)} J`);
  check(Math.abs(a - b) < 1e-6 && Math.abs(i1 * a + i2 * b - (i1 * w1 + i2 * w2)) < 1e-6, "engagement keeps momentum and ends locked");
}

// Dropping the clutch at a standstill: at 1000 rpm the engine stalls; at the
// launch speed (2800 rpm), with full throttle, it does not.
function drop(rpm) {
  const run = new Run(new manual.Manual(), "Dry");
  run.manual = true;
  const t = run.train;
  t.engine.omega = rpm / RPM;
  for (let i = 0; i < 3000; i++) {
    const c = { throttle: rpm > 2000 ? 1 : 0.15, brake: 0, clutch: 0, gear: 1 };
    run.car.step(0.001, c, t, surface("Dry"));
    if (t.engine.stalled) return true;
  }
  return false;
}
check(drop(1000), "clutch dropped at 1000 rpm: stalls");
check(!drop(2800), "clutch dropped at 2800 rpm with full throttle: runs");

/** A scripted launch's 0–100 km/h time. */
function launch(train) {
  const run = new Run(train, "Dry");
  for (let i = 0; i < 30000 && run.lastZeroTo100 === null; i++) run.step(0.001);
  return run.lastZeroTo100;
}

// Changing up at the limiter is quickest: the gears' force curves cross
// only at it or just below (fifth to sixth at 6670 rpm), and changing
// earlier is slower.
{
  check(manual.SHIFTS.every((w) => w * RPM > 6600), `best shifts at or near the limiter: ${manual.SHIFTS.map((w) => Math.round(w * RPM))}`);
  const saved = [...manual.SHIFTS];
  const times = {};
  for (const rpm of [5200, 6000, 6700]) {
    for (let g = 0; g < saved.length; g++) manual.SHIFTS[g] = rpm / RPM;
    times[rpm] = launch(new manual.Manual());
  }
  saved.forEach((w, g) => (manual.SHIFTS[g] = w));
  check(times[6700] < times[6000] && times[6000] < times[5200], `0–100 by shift speed: ${JSON.stringify(times)}`);
}

// The CVT holds the engine at its peak-power speed once the ratio can (from
// about 60 km/h until the ratio runs out), within 100 rpm.
{
  const run = new Run(new cvt.Cvt(), "Dry");
  const target = cvt.targetSpeed(1) * RPM;
  let worst = 0;
  let samples = 0;
  for (let i = 0; i < 20000; i++) {
    run.step(0.001);
    const v = run.car.v * 3.6;
    if (run.phase === "go" && v > 70 && v < 135 && run.train.ratio > cvt.HIGH + 0.01) {
      worst = Math.max(worst, Math.abs(run.train.engineSpeed() * RPM - target));
      samples++;
    }
  }
  check(samples > 1000 && worst < 100, `CVT engine within ${worst.toFixed(0)} rpm of ${target.toFixed(0)} rpm (${samples} samples)`);
}

// The torque converter multiplies by 2 at stall and passes torque 1:1 past
// its coupling point.
check(Math.abs(converter(200, 0).ratio - 2) < 1e-12 && converter(200, 190).ratio === 1, "converter torque ratio");

// The launches: every one reaches 100 km/h, the dual-clutch quickest of the
// engines (no gap in drive), the electric car quickest of all.
const times = {};
for (const [name, m] of Object.entries(make)) times[name] = launch(m());
for (const [name, t] of Object.entries(times)) check(t !== null && t > 4 && t < 10, `${name}: 0–100 in ${t} s`);
check(times["dual-clutch"] < times.manual && times["dual-clutch"] < times.automatic, `dual-clutch quickest of the engines: ${JSON.stringify(times)}`);
check(times.electric < times["dual-clutch"], "the electric car quickest");
if (process.env.SHOW) console.log(times);
check(Engine.peakPower()[0] > 140000, "engine peak power");

if (failures > 0) {
  console.error(`${failures} transmissions test(s) failed`);
  process.exit(1);
}
console.log("transmissions: all checks passed");
