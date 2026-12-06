// Property tests of the differentials (run by scripts/experiment-tests.sh):
// the shared files are the canonical copies; an open differential always
// gives equal torque, a locked one equal speed, a limited-slip one keeps the
// torque difference within its locking and loses as heat exactly the power
// that difference costs; and the scenes come out in the order the README
// gives (the split-μ launch, the tight turn, the hairpin).
import { readFileSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const { Run } = await import(`${root}/shared/world.ts`);
const { sceneFor } = await import(`${root}/shared/scenes.ts`);
const make = {};
for (const m of ["open", "locked", "limited-slip", "torque-vectoring"]) make[m] = (await import(`${root}/${m}/model.ts`)).make;

let failures = 0;
function check(ok, what) {
  if (!ok) {
    failures++;
    console.error("FAIL", what);
  }
}

for (const [file, home] of [
  ["tyre.ts", "tyres"],
  ["car.ts", "handling"],
  ["powertrain.ts", "transmissions"],
]) {
  check(readFileSync(`${root}/shared/${file}`, "utf8") === readFileSync(`${root}/../${home}/shared/${file}`, "utf8"), `shared/${file} differs from experiments/${home}/shared/${file}`);
}

/** Runs a scene with a differential; calls `each(run)` every step. */
function drive(name, params, each = () => {}) {
  const p = { scene: "Split-μ launch", surface: "Dry", throttle: 35, ...params };
  const run = new Run(make[name](p), sceneFor(p));
  for (let i = 0; i < 45000 && !run.finished(); i++) {
    run.step(0.001);
    each(run);
  }
  return run;
}

// Open: equal torque at every step. Locked: equal speed at every step.
{
  let worst = 0;
  drive("open", {}, (run) => (worst = Math.max(worst, Math.abs(run.car.wheels[2].drive - run.car.wheels[3].drive))));
  check(worst < 1e-9, `open: torques differ by ${worst} N m`);
  let apart = 0;
  drive("locked", { scene: "Tight turn" }, (run) => (apart = Math.max(apart, Math.abs(run.car.wheels[2].omega - run.car.wheels[3].omega))));
  check(apart < 1e-9, `locked: speeds differ by ${apart} rad/s`);
}

// Limited-slip: |TL − TR| ≤ locking × |T| + 2 × preload, and the power the
// axle takes in, less what the wheels take out, is the clutch's heat
// (Tc times the speed difference, never negative).
{
  let over = 0;
  let mismatch = 0;
  let negative = 0;
  for (const scene of ["Split-μ launch", "Tight turn"]) {
    drive("limited-slip", { scene, locking: 40, preload: 60 }, (run) => {
      const [, , l, r] = run.car.wheels;
      const t = run.line.axle;
      over = Math.max(over, Math.abs(l.drive - r.drive) - (0.4 * Math.abs(t) + 120));
      const into = (t * (l.omega + r.omega)) / 2;
      const out = l.drive * l.omega + r.drive * r.omega;
      const heat = run.line.clutch * (l.omega - r.omega);
      mismatch = Math.max(mismatch, Math.abs(into - out - heat));
      negative = Math.min(negative, into - out);
    });
  }
  check(over < 1e-6, `limited-slip: torque difference over its limit by ${over} N m`);
  check(mismatch < 1e-6, `limited-slip: power in − out differs from the clutch's heat by ${mismatch} W`);
  check(negative > -1e-6, `limited-slip: the clutch made power (${negative} W)`);
}

// The split-μ launch (35% throttle): 5 s in, the open differential is
// slowest, the limited-slip in between, the locked and vectoring ones
// fastest; the open one's left wheel spins.
{
  const at = {};
  for (const name of Object.keys(make)) {
    const notes = drive(name, {}).scene.notes();
    at[name] = Number(/: (\d+) km\/h/.exec(notes[0])[1]);
  }
  check(at.open < at["limited-slip"] && at["limited-slip"] < at.locked && at.locked <= at["torque-vectoring"] + 1, `split-μ speeds ${JSON.stringify(at)}`);
  check(at.open < 0.5 * at.locked, `open much slower than locked: ${JSON.stringify(at)}`);
}

// The tight turn: the open differential follows the geometry's circle
// within 1%, the locked one turns at least 5% wider and winds up.
{
  const radius = (name) => {
    const notes = drive(name, { scene: "Tight turn" }).scene.notes();
    const [, r, ideal] = /circle ([\d.]+) m \(geometry: ([\d.]+) m\)/.exec(notes[0]).map(Number);
    return { r, ideal, windup: Number(/differ by (\d+)/.exec(notes[1])[1]) };
  };
  const open = radius("open");
  const locked = radius("locked");
  check(Math.abs(open.r / open.ideal - 1) < 0.01, `open circle ${open.r} vs ${open.ideal}`);
  check(locked.r > 1.05 * open.r && locked.windup > 1000, `locked circle ${locked.r} (wind-up ${locked.windup} N m)`);
}

// The hairpin at half throttle: torque vectoring runs least wide.
{
  const wide = {};
  for (const name of Object.keys(make)) {
    const notes = drive(name, { scene: "Hairpin exit", throttle: 50 }).scene.notes();
    wide[name] = Number(/ran ([\d.]+) m wide/.exec(notes[1])[1]);
  }
  check(wide["torque-vectoring"] < Math.min(wide.open, wide.locked, wide["limited-slip"]), `hairpin widths ${JSON.stringify(wide)}`);
}

if (failures > 0) {
  console.error(`${failures} differentials test(s) failed`);
  process.exit(1);
}
console.log("differentials: all checks passed");
