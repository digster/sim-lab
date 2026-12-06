// Property tests of the handling models (run by scripts/experiment-tests.sh):
// the shared tyre is Tyre Models' own; all four models drive the same circle
// at walking pace; the linear model has its closed-form yaw rate and critical
// speed; the nonlinear models agree with it for small steering, never
// corner harder than their tyres allow, and lap the circuit; and the
// sine-with-dwell and lift-off results the README quotes hold.
import { readFileSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const { Run } = await import(`${root}/shared/run.ts`);
const { CAR, G, axleLoads } = await import(`${root}/shared/car.ts`);
const { surface } = await import(`${root}/shared/tyre.ts`);
const { axleStiffness, understeerGradient } = await import(`${root}/linear-bicycle/model.ts`);
const make = {};
for (const m of ["kinematic-bicycle", "linear-bicycle", "single-track", "two-track"]) make[m] = (await import(`${root}/${m}/model.ts`)).make;

let failures = 0;
function check(ok, what) {
  if (!ok) {
    failures++;
    console.error("FAIL", what);
  }
}
const DEG = Math.PI / 180;
const dry = surface("Dry");

// The shared tyre is a copy of Tyre Models' (an experiment lists only its own files).
check(
  readFileSync(`${root}/shared/tyre.ts`, "utf8") === readFileSync(`${root}/../tyres/shared/tyre.ts`, "utf8"),
  "shared/tyre.ts differs from experiments/tyres/shared/tyre.ts: copy it across",
);

/** Drives a model with the steering held at `steer` and the speed held at `speed` for `seconds`; returns the car. */
function hold(name, steer, speed, seconds, params = {}) {
  const car = make[name]();
  car.reset({ x: 0, y: 0, heading: 0, speed });
  for (let i = 0; i < seconds * 1000; i++) {
    const e = speed - car.u;
    car.step(0.001, { steer, throttle: Math.max(0, Math.min(1, 0.5 * e + 0.05)), brake: e < -0.3 ? 0.1 : 0, handbrake: 0 }, dry, params);
  }
  return car;
}

// Walking pace (3 m/s), steer for a 20 m circle: every model drives the same
// circle, the radius of the kinematic bicycle's centre of gravity.
{
  const steer = Math.atan(CAR.wheelbase / 20);
  const expected = Math.hypot(20, CAR.b);
  for (const name of Object.keys(make)) {
    const car = hold(name, steer, 3, 20);
    const radius = Math.hypot(car.u, car.v) / car.r;
    check(Math.abs(radius / expected - 1) < 0.03, `${name} at walking pace: radius ${radius.toFixed(2)} m, kinematic ${expected.toFixed(2)} m`);
  }
}

// The linear model's steady yaw rate is u δ / (L + K u²).
const [loadF, loadR] = axleLoads();
const gradient = (kf, kr) => understeerGradient(axleStiffness(dry, kf, loadF), axleStiffness(dry, kr, loadR, CAR.rearGrip));
const K = gradient(CAR.frontStiffness, CAR.rearStiffness);
for (const u of [10, 20, 30]) {
  const car = hold("linear-bicycle", 1 * DEG, u, 8);
  const expected = (u * 1 * DEG) / (CAR.wheelbase + K * u * u);
  check(Math.abs(car.r / expected - 1) < 0.01, `linear at ${u} m/s: yaw rate ${car.r.toFixed(4)} vs ${expected.toFixed(4)} rad/s`);
}
check(Math.abs(Math.sqrt(CAR.wheelbase / K) * 3.6 - 110) < 1, `characteristic speed ${Math.sqrt(CAR.wheelbase / K) * 3.6} km/h`);

// ...and an oversteering car (K < 0) is stable below its critical speed
// √(−L/K) and diverges above it: after a small steer the yaw rate settles
// at 0.9 of the critical speed, and at 1.2 the car spins.
{
  const params = { frontStiffness: 1.0, rearStiffness: 0.6 };
  const Ko = gradient(1.0, 0.6);
  const critical = Math.sqrt(-CAR.wheelbase / Ko);
  check(Math.abs(critical * 3.6 - 113) < 1, `critical speed ${critical * 3.6} km/h`);
  const slow = hold("linear-bicycle", 0.2 * DEG, 0.9 * critical, 6, params);
  const slower = hold("linear-bicycle", 0.2 * DEG, 0.9 * critical, 8, params);
  check(Math.abs(slower.r / slow.r - 1) < 0.02, `below critical speed the yaw rate settles (${slow.r} → ${slower.r})`);
  // Above it, the same small steer makes the sideslip grow exponentially
  // (more than three times over from 1.5 s to 3 s; below it, it settles).
  const sideslip = (car) => Math.abs(Math.atan2(car.v, Math.abs(car.u))) / DEG;
  const growth = (f) => sideslip(hold("linear-bicycle", 0.2 * DEG, f * critical, 3, params)) / sideslip(hold("linear-bicycle", 0.2 * DEG, f * critical, 1.5, params));
  check(growth(0.9) < 1.6, `below critical speed the sideslip settles (×${growth(0.9).toFixed(2)})`);
  check(growth(1.2) > 3, `above critical speed the sideslip grows (×${growth(1.2).toFixed(2)})`);
}

// For small steering the nonlinear models agree with the linear one
// (within 4%: their tyres' slope at zero slip is the linear stiffness;
// what is left is the speed control's longitudinal slip).
{
  const linear = hold("linear-bicycle", 0.5 * DEG, 20, 8).r;
  for (const name of ["single-track", "two-track"]) {
    const r = hold(name, 0.5 * DEG, 20, 8).r;
    check(Math.abs(r / linear - 1) < 0.04, `${name} small steer: ${r.toFixed(4)} vs linear ${linear.toFixed(4)} rad/s`);
  }
}

/** Runs a scripted manoeuvre to its end; returns the run and the largest lateral acceleration seen. */
function script(name, manoeuvre, params = {}, limit = 90000) {
  const run = new Run(make[name], manoeuvre, { surface: "Dry", ...params });
  let ay = 0;
  for (let i = 0; i < limit && !run.driver.finished; i++) {
    run.step(0.001);
    ay = Math.max(ay, Math.abs(run.car.ay));
  }
  return { run, ay };
}

// On the skidpad the nonlinear models never corner harder than their tyres
// allow (μ with load sensitivity and the rear's 10% extra grip: under
// 1.1 g dry, 0.9 g wet), while the linear and kinematic ones go far past it.
for (const [road, cap] of [["Dry", 1.1], ["Wet", 0.9]]) {
  for (const name of ["single-track", "two-track"]) {
    const { run, ay } = script(name, "Skidpad", { surface: road });
    check(ay / G < cap, `${name} on ${road}: ${(ay / G).toFixed(2)} g`);
    check(run.held.ay / G > 0.6 * surface(road).mu, `${name} on ${road} held the circle to ${(run.held.ay / G).toFixed(2)} g`);
  }
}
check(script("linear-bicycle", "Skidpad").run.held.ay / G > 1.5, "the linear model's grip has no limit");

// Every model laps the circuit without spinning.
for (const name of Object.keys(make)) {
  const { run } = script(name, "Circuit", {}, 100000);
  check(!run.driver.spun && run.laps.length >= 1, `${name} laps the circuit (${run.laps.map((l) => l.toFixed(1))})`);
}

// Sine with dwell at 10°: the linear models recover (the yaw rate 1 s after
// the steering is under 5% of its peak, sideslip under 8°: the kinematic
// bicycle's is geometry, atan(b tan δ / L), 5° at 10° of steer); the nonlinear
// ones spin (sideslip past 30°, or still turning at over 35%). At 6°
// everything recovers.
for (const name of Object.keys(make)) {
  const nonlinear = name === "single-track" || name === "two-track";
  const { run } = script(name, "Sine with dwell");
  const ratio = run.sine.after / run.sine.peak;
  const sideslip = run.sine.sideslip / DEG;
  check(
    nonlinear ? ratio > 0.35 || sideslip > 30 : ratio < 0.05 && sideslip < 8,
    `${name} sine with dwell at 10°: ${(ratio * 100).toFixed(0)}%, sideslip ${sideslip.toFixed(0)}°`,
  );
  const gentle = script(name, "Sine with dwell", { sineAmplitude: 6 }).run;
  check(gentle.sine.sideslip / DEG < 10, `${name} recovers at 6° (sideslip ${(gentle.sine.sideslip / DEG).toFixed(0)}°)`);
}

// Lifting off in a turn tightens the nonlinear cars' line (the yaw rate
// rises by over 10%) and leaves the linear ones' unchanged.
for (const name of Object.keys(make)) {
  const { run } = script(name, "Lift off in a turn");
  const rise = run.lift.peak / run.lift.before - 1;
  const nonlinear = name === "single-track" || name === "two-track";
  check(nonlinear ? rise > 0.1 : Math.abs(rise) < 0.01, `${name} lift-off: yaw rate +${(rise * 100).toFixed(0)}%`);
}

if (failures > 0) {
  console.error(`${failures} handling test(s) failed`);
  process.exit(1);
}
console.log("vehicle handling: all checks passed");
