// Property tests of the brake controllers (run by scripts/experiment-tests.sh):
// the shared files are the canonical copies; no controller gives a brake
// more than the pedal asks; no stop beats the tyres' best and the brakes
// never take more energy than the car loses; and the scenes come out as
// the README says (the orders on dry and wet, the swerve, split-μ, fade).
import { readFileSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const { Run } = await import(`${root}/shared/world.ts`);
const { sceneFor, bestStop } = await import(`${root}/shared/scenes.ts`);
const { FULL, padGrip } = await import(`${root}/shared/brakes.ts`);
const { CAR } = await import(`${root}/shared/car.ts`);
const NAMES = ["locked", "threshold", "abs", "slip-control"];
const make = {};
for (const m of NAMES) make[m] = (await import(`${root}/${m}/model.ts`)).make;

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

/** Runs a scene with a controller; calls `each(run, brakes)` every step. */
function drive(name, params, each = () => {}) {
  const p = { scene: "Straight stop", surface: "Dry", ...params };
  const brakes = make[name](p);
  const run = new Run(brakes, sceneFor(p, brakes));
  for (let i = 0; i < 300000 && !run.finished(); i++) {
    run.step(0.001);
    each(run, brakes);
  }
  return { run, brakes, notes: run.scene.notes().join(" | ") };
}

const number = (re, text) => Number(re.exec(text)?.[1] ?? Number.NaN);

// Straight stops: never shorter than the tyres' best; the brakes never get
// more than the pedal asks (a modulator only holds or lets go), nor more
// than their pads give; their heat is never more than the energy the car
// loses.
const stops = {};
for (const road of ["Dry", "Wet", "Snow", "Ice"]) {
  for (const name of NAMES) {
    let over = 0;
    let start = null;
    const { run, brakes, notes } = drive(name, { surface: road }, (r, b) => {
      start ??= 0.5 * CAR.mass * (r.car.u ** 2 + r.car.v ** 2);
      r.car.wheels.forEach((w, i) => {
        over = Math.max(over, w.brake - FULL[i] * padGrip(b.temperature[i]) - 1e-9);
      });
    });
    const distance = number(/stopped in ([\d.]+) m/, notes);
    stops[`${name} ${road}`] = distance;
    check(distance >= bestStop(road, 100 / 3.6), `${name} on ${road}: ${distance} m beats the tyres' best ${bestStop(road, 100 / 3.6).toFixed(1)} m`);
    check(over <= 0, `${name} on ${road}: a brake got ${over} N m more than it can give`);
    const lost = start - 0.5 * CAR.mass * (run.car.u ** 2 + run.car.v ** 2);
    check(brakes.heat <= lost * 1.001, `${name} on ${road}: brakes took ${brakes.heat.toFixed(0)} J of ${lost.toFixed(0)} J`);
  }
}
// The orders: on dry and wet, ABS and the slip controller stop shorter than
// locked wheels; the slip controller (knowing the road) is the shortest on
// every road; threshold braking set for dry locks on wet.
for (const road of ["Dry", "Wet"]) {
  check(stops[`abs ${road}`] < stops[`locked ${road}`], `${road}: ABS ${stops[`abs ${road}`]} m should beat locked ${stops[`locked ${road}`]} m`);
}
for (const road of ["Dry", "Wet", "Snow", "Ice"]) {
  for (const name of ["locked", "threshold", "abs"]) check(stops[`slip-control ${road}`] <= stops[`${name} ${road}`], `${road}: slip control should stop shortest (vs ${name})`);
}
check(stops["threshold Wet"] > stops["abs Wet"] * 1.1, "threshold braking set for dry should do badly on wet");

// Brake and swerve: locked wheels cannot steer and hit the obstacle; ABS
// and the slip controller steer round it.
for (const road of ["Dry", "Wet"]) {
  const result = Object.fromEntries(NAMES.map((n) => [n, drive(n, { scene: "Brake and swerve", surface: road }).notes]));
  check(/hit the obstacle/.test(result.locked), `${road} swerve: locked should hit (${result.locked})`);
  for (const n of ["abs", "slip-control"]) check(/cleared the obstacle/.test(result[n]), `${road} swerve: ${n} should clear (${result[n]})`);
}

// Split-μ: braking each side to its own limit spins the car (locked, the
// slip controller); ABS's select-low rear and slow yaw build-up keep it
// pointing down the road.
const split = Object.fromEntries(NAMES.map((n) => [n, number(/turned up to ([\d.]+)°/, drive(n, { scene: "Split-μ stop" }).notes)]));
check(split.abs < 15, `split-μ: ABS turned ${split.abs}°`);
check(split.locked > 45 && split["slip-control"] > 45, `split-μ: locked (${split.locked}°) and slip control (${split["slip-control"]}°) should spin`);

// Fade: ten hard stops heat ABS's discs past 450 °C and lengthen its stops;
// locked wheels put the energy into the tyres, so their discs stay cool.
const fade = drive("abs", { scene: "Repeated stops" });
const first = number(/stop 1: ([\d.]+) m/, fade.notes);
const tenth = number(/stop 10: ([\d.]+) m/, fade.notes);
const hot = number(/front discs (\d+) °C/, fade.notes);
check(hot > 450 && tenth > first * 1.05, `fade: ABS stops ${first} → ${tenth} m at ${hot} °C`);
const cool = number(/front discs (\d+) °C/, drive("locked", { scene: "Repeated stops" }).notes);
check(cool < 150, `fade: locked wheels' discs reached ${cool} °C`);

if (failures > 0) {
  console.error(`braking: ${failures} check(s) failed`);
  process.exit(1);
}
console.log("braking: all checks passed");
