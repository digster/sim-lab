// Property tests of the drive layouts (run by scripts/experiment-tests.sh):
// the shared files are the canonical copies; every layout's drive torques
// add up to the gearbox's output, the all-wheel drive keeps its split, the
// on-demand coupling never passes more than it can hold; each layout's
// grip-limited launch is within a few percent of its closed form (the
// weight moving back on the axles, the tyres' load sensitivity); and the
// scenes come out in the order the README gives.
import { readFileSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const { Run } = await import(`${root}/shared/world.ts`);
const { sceneFor } = await import(`${root}/shared/scenes.ts`);
const { FINAL } = await import(`${root}/shared/autobox.ts`);
const { CAR, G } = await import(`${root}/shared/car.ts`);
const { peakMu, surface } = await import(`${root}/shared/tyre.ts`);
const LAYOUTS = ["front-wheel-drive", "rear-wheel-drive", "all-wheel-drive", "on-demand"];
const make = {};
for (const m of LAYOUTS) make[m] = (await import(`${root}/${m}/model.ts`)).make;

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
  ["fourwheel.ts", "differentials"],
  ["autobox.ts", "differentials"],
  ["world.ts", "differentials"],
]) {
  check(readFileSync(`${root}/shared/${file}`, "utf8") === readFileSync(`${root}/../${home}/shared/${file}`, "utf8"), `shared/${file} differs from experiments/${home}/shared/${file}`);
}

/** Runs a scene with a layout (52% of the weight on the front, the sketches' default) until it is over or `until` says so; calls `each(run, line)` every step. */
function drive(name, params, { each = () => {}, until = () => false } = {}) {
  const p = { scene: "Launch", surface: "Dry", ...params };
  const line = make[name](p);
  const run = new Run(line, sceneFor(p), { frontWeight: (p.weight ?? 52) / 100 });
  for (let i = 0; i < 300000 && !run.finished() && !until(run); i++) {
    run.step(0.001);
    each(run, line);
  }
  return { run, line };
}

/**
 * The closed-form launch limit (g) on a flat road for a front share s of
 * the drive (null: shared ideally): each axle can push its load times the
 * peak grip at that load (the rear's 10% more), the load moving back by
 * m a h / L; the drive also overcomes rolling resistance.
 */
function limit(road, share, frontWeight = 0.52) {
  const s = surface(road);
  const L = CAR.wheelbase;
  const b = L * frontWeight;
  const a = L - b;
  const ok = (x) => {
    const ff = (CAR.mass * G * (b - x * CAR.cgHeight)) / L;
    const fr = (CAR.mass * G * (a + x * CAR.cgHeight)) / L;
    const capF = peakMu(s, ff / 2) * ff;
    const capR = peakMu(s, fr / 2) * CAR.rearGrip * fr;
    const need = CAR.mass * G * (x + CAR.rolling);
    if (share === null) return need <= capF + capR;
    return share * need <= capF && (1 - share) * need <= capR;
  };
  let lo = 0;
  let hi = 2;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** The mean acceleration (g) from 10 to 30 km/h in a launch. */
function launch(name, params) {
  let t10 = null;
  let t30 = null;
  drive(name, params, {
    each: (run) => {
      const v = run.car.u * 3.6;
      if (t10 === null && v >= 10) t10 = run.time;
      if (t30 === null && v >= 30) t30 = run.time;
    },
    until: () => t30 !== null,
  });
  return 20 / 3.6 / (t30 - t10) / G;
}

// Every layout: the wheels' drive torques add up to the gearbox's output
// through the final drive (no torque made or lost between them), on a
// launch and in a corner. The all-wheel drive keeps its split; the
// on-demand coupling stays within its capacity, which stays within its
// limit, and is open under braking.
for (const name of LAYOUTS) {
  for (const params of [{ surface: "Snow" }, { scene: "Power in a corner", surface: "Wet" }]) {
    let worst = 0;
    let split = 0;
    let over = 0;
    let braked = 0;
    drive(name, params, {
      each: (run, line) => {
        const w = run.car.wheels;
        const total = w.reduce((s, x) => s + x.drive, 0);
        worst = Math.max(worst, Math.abs(total - line.shaft * FINAL));
        if (name === "all-wheel-drive" && Math.abs(total) > 50) split = Math.max(split, Math.abs((w[0].drive + w[1].drive) / total - line.share));
        if (name === "on-demand") {
          over = Math.max(over, Math.abs(line.clutch) - line.capacity, line.capacity - line.most);
          if (run.controls.brake > 0) braked = Math.max(braked, Math.abs(line.clutch));
        }
      },
    });
    check(worst < 1e-6, `${name} (${params.scene ?? "Launch"}): drive torques differ from the gearbox's output by ${worst} N m`);
    if (name === "all-wheel-drive") check(split < 1e-9, `all-wheel drive: front share off its split by ${split}`);
    if (name === "on-demand") {
      check(over < 1e-6, `on demand: the clutch passed ${over} N m past its capacity or limit`);
      check(braked === 0, `on demand: the clutch passed ${braked} N m while braking`);
    }
  }
}

// The grip-limited launch, against its closed form, within 5% (traction
// control holds the driven wheels near the peak, not exactly at it). The
// on-demand car adapts its split, so it is held to the ideal one.
const launches = [
  ["front-wheel-drive", "Dry", 1],
  ["rear-wheel-drive", "Dry", 0],
  ["front-wheel-drive", "Wet", 1],
  ["rear-wheel-drive", "Wet", 0],
  ["front-wheel-drive", "Snow", 1],
  ["rear-wheel-drive", "Snow", 0],
  ["all-wheel-drive", "Snow", 0.4],
  ["on-demand", "Snow", null],
];
const measured = {};
for (const [name, road, share] of launches) {
  const got = launch(name, { surface: road });
  const want = limit(road, share);
  measured[`${name} ${road}`] = got;
  check(got <= want * 1.01 && got >= want * 0.95, `${name} on ${road}: launch ${got.toFixed(3)} g, closed form ${want.toFixed(3)} g`);
}
// Rear drive gains from the weight moving back, front drive loses: on dry
// the rear-driven car launches half as hard again; the weight moved rearwards
// helps rear drive and hurts front drive.
check(measured["rear-wheel-drive Dry"] > 1.4 * measured["front-wheel-drive Dry"], "rear drive should launch far harder than front drive on dry");
const heavyFront = launch("front-wheel-drive", { weight: 62 });
const midEngine = launch("front-wheel-drive", { weight: 42 });
check(heavyFront > measured["front-wheel-drive Dry"] && midEngine < measured["front-wheel-drive Dry"], "front drive should launch harder with more weight on the front");
check(launch("rear-wheel-drive", { weight: 62, surface: "Snow" }) < measured["rear-wheel-drive Snow"], "rear drive should launch less hard with more weight on the front");

// The on-demand coupling reacts late: front drive at first, the rear
// following a fraction of a second later, later still with a slower pump.
for (const [reaction, most] of [
  [0.3, 0.35],
  [0.8, 0.7],
]) {
  let at = null;
  drive("on-demand", { surface: "Snow", reaction }, { each: (run, line) => (at ??= line.clutch > 500 ? run.time - 1 : null), until: () => at !== null });
  check(at !== null && at > 0.05 && at < most, `on demand (reaction ${reaction} s): 500 N m to the rear after ${at} s`);
}

// The hill start on snow: front drive cannot climb 14%, rear drive barely
// can, all-wheel drive easily (the slope tips the weight back).
const hill = Object.fromEntries(LAYOUTS.map((n) => [n, drive(n, { scene: "Hill start on snow" }).run.car.x]));
check(hill["front-wheel-drive"] < 50, `front drive should not climb the snowy hill (got ${hill["front-wheel-drive"].toFixed(1)} m)`);
for (const n of ["rear-wheel-drive", "all-wheel-drive", "on-demand"]) check(hill[n] >= 50, `${n} should climb the snowy hill (got ${hill[n].toFixed(1)} m)`);

// Full throttle in a wet corner, no traction control: the front-driven
// car runs wide (turns less than the steering asks), the rear-driven one
// turns tighter (here it spins).
function corner(name) {
  let before = 0;
  let after = 0;
  let wide = 0;
  drive(name, { scene: "Power in a corner", surface: "Wet", traction: false }, {
    each: (run) => {
      const c = run.car;
      const share = (c.r * CAR.wheelbase) / Math.max(1e-3, c.u * Math.tan(c.steer));
      if (run.time < 9) before = share;
      else if (run.time <= 10.5) {
        after = share;
        wide = Math.hypot(c.x, c.y - 20) - 20;
      }
    },
  });
  return { before, after, wide };
}
const fwd = corner("front-wheel-drive");
const rwd = corner("rear-wheel-drive");
check(fwd.after < fwd.before - 0.1 && fwd.wide > 0.5, `front drive under power should run wide (${JSON.stringify(fwd)})`);
check(rwd.after > rwd.before + 0.1, `rear drive under power should turn tighter (${JSON.stringify(rwd)})`);

// A lap on snow: the all-wheel-drive cars are quicker than either
// two-wheel-drive one; on dry, front drive is the slowest out of corners.
function lap(name, road) {
  const { run } = drive(name, { scene: "Circuit", surface: road });
  const note = run.scene.notes()[0] ?? "";
  return Number(/lap ([\d.]+) s/.exec(note)?.[1] ?? Number.NaN);
}
const snow = Object.fromEntries(LAYOUTS.map((n) => [n, lap(n, "Snow")]));
for (const n of LAYOUTS) check(snow[n] > 60 && snow[n] < 90, `${n}: snow lap ${snow[n]} s (spun?)`);
check(Math.max(snow["all-wheel-drive"], snow["on-demand"]) < Math.min(snow["front-wheel-drive"], snow["rear-wheel-drive"]), `snow laps out of order: ${JSON.stringify(snow)}`);
const dryFront = lap("front-wheel-drive", "Dry");
const dryRear = lap("rear-wheel-drive", "Dry");
check(dryFront > dryRear, `dry laps: front drive ${dryFront} s should be slower than rear drive ${dryRear} s`);

if (failures > 0) {
  console.error(`drive-layouts: ${failures} check(s) failed`);
  process.exit(1);
}
console.log("drive-layouts: all checks passed");
