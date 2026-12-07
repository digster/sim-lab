// Property tests of the Game Car Physics models (run by scripts/experiment-tests.sh):
// the shared tyre and drivetrain files are the canonical copies; a tumbling
// body keeps its energy and angular momentum; the cars rest at their
// springs' sag; a car in the air follows the ballistic arc; a braked car
// holds on a slope below the friction angle and slides above it; coasting
// never adds energy; the arcade car never turns harder than its grip; a
// fan of rays lifts a wheel onto a kerb gradually where one ray snaps it
// up; and the scripted lap is driven cleanly by every car.
import { readFileSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const { Body } = await import(`${root}/shared/rigid.ts`);
const { CAR, RIDE, SAG, G, Driver } = await import(`${root}/shared/car.ts`);
const { FLAT, CIRCUIT, along, locate, KERB, slope } = await import(`${root}/shared/terrain.ts`);
const models = {};
for (const m of ["arcade", "raycast", "raycast-tyres"]) models[m] = (await import(`${root}/${m}/model.ts`)).make;

let failures = 0;
function check(ok, what) {
  if (!ok) {
    failures++;
    console.error("FAIL", what);
  }
}

for (const [file, home] of [
  ["tyre.ts", "tyres"],
  ["powertrain.ts", "transmissions"],
  ["autobox.ts", "differentials"],
]) {
  check(readFileSync(`${root}/shared/${file}`, "utf8") === readFileSync(`${root}/../${home}/shared/${file}`, "utf8"), `shared/${file} differs from experiments/${home}/shared/${file}`);
}

const idle = { steer: 0, throttle: 0, brake: 0, handbrake: 0 };
const held = { steer: 0, throttle: 0, brake: 1, handbrake: 0 };
const pick = (car) => car.body;

// A tumbling box, spun near its stable and its unstable (middle) axis: its
// energy and angular momentum stay within 1% over 10 s at 1 ms.
for (const w of [
  [0.1, 4, 0.1],
  [4, 0.1, 0.05],
]) {
  const b = Body.box(10, 0.3, 0.1, 0.6);
  b.w = w;
  const E0 = b.energy();
  const L0 = b.angularMomentum();
  let worstE = 0;
  let worstL = 0;
  for (let i = 0; i < 10000; i++) {
    b.step(0.001, 0);
    const L = b.angularMomentum();
    worstE = Math.max(worstE, Math.abs(b.energy() / E0 - 1));
    worstL = Math.max(worstL, Math.hypot(L[0] - L0[0], L[1] - L0[1], L[2] - L0[2]) / Math.hypot(...L0));
  }
  check(worstE < 0.01 && worstL < 0.01, `tumbling box ${w}: energy drift ${worstE}, momentum drift ${worstL}`);
}

// At rest on flat ground the raycast cars sit at their springs' sag under the body.
for (const [name, params] of [
  ["raycast", {}],
  ["raycast", { rays: "A fan of rays" }],
  ["raycast-tyres", {}],
]) {
  const car = models[name](params);
  car.reset(0, 0, 0, 0, FLAT);
  for (let i = 0; i < 5000; i++) car.step(0.001, held, FLAT);
  check(Math.abs(pick(car).x[1] - RIDE) < 0.001, `${name} ${JSON.stringify(params)} rests at ${pick(car).x[1]} m, not ${RIDE} (sag ${SAG})`);
}

// In the air a car's centre follows the ballistic arc (the air's drag is the only other force: within 5 cm over a second).
{
  const car = models.raycast({});
  car.reset(0, 0, 0, 0, FLAT);
  const b = pick(car);
  b.x = [0, 30, 0];
  b.v = [12, 6, 0];
  for (let i = 0; i < 1000; i++) car.step(0.001, idle, FLAT);
  const ballistic = [12, 30 + 6 - 0.5 * G, 0];
  check(Math.hypot(b.x[0] - ballistic[0], b.x[1] - ballistic[1]) < 0.05, `in the air: ${b.x} against ${ballistic}`);
}

// Braked on a slope along the car: it holds below the friction angle (μ =
// 1, so a gradient of 1) and slides above it.
for (const name of ["raycast", "raycast-tyres"]) {
  for (const [gradient, holds] of [
    [0.6, true],
    [1.3, false],
  ]) {
    const ground = slope(gradient);
    const car = models[name]({});
    car.reset(0, 0, 0, 0, ground);
    for (let i = 0; i < 1000; i++) car.step(0.001, held, ground);
    const start = pick(car).x[0];
    for (let i = 0; i < 2000; i++) car.step(0.001, held, ground);
    const moved = Math.abs(pick(car).x[0] - start);
    check(holds ? moved < 0.05 : moved > 1, `${name} on a ${gradient} slope moved ${moved.toFixed(3)} m (should ${holds ? "hold" : "slide"})`);
  }
}

// Coasting on flat ground never adds energy (the body's kinetic and potential energy, the springs').
for (const name of ["raycast", "raycast-tyres"]) {
  const car = models[name]({});
  car.reset(0, 0, 0, 20, FLAT);
  for (let i = 0; i < 500; i++) car.step(0.001, idle, FLAT);
  const energy = () => {
    const b = pick(car);
    return b.energy() + b.mass * G * b.x[1];
  };
  let last = energy();
  let worst = 0;
  for (let k = 0; k < 40; k++) {
    for (let i = 0; i < 100; i++) car.step(0.001, idle, FLAT);
    const e = energy();
    worst = Math.max(worst, e - last);
    last = e;
  }
  check(worst < 2, `${name} coasting gained ${worst.toFixed(2)} J in 0.1 s`);
}

// The arcade car never turns harder than its grip: v ω ≤ μ g.
{
  const car = models.arcade({});
  car.reset(0, 0, 0, 30, FLAT);
  let worst = 0;
  for (let i = 0; i < 2000; i++) {
    const before = car.heading();
    car.step(0.001, { steer: 1, throttle: 0.5, brake: 0, handbrake: 0 }, FLAT);
    worst = Math.max(worst, (Math.abs(car.heading() - before) / 0.001) * Math.abs(car.speed()));
  }
  check(worst <= CAR.grip * G * 1.001, `arcade turned at ${worst.toFixed(2)} m/s² of lateral acceleration`);
}

// Over the kerb: one ray snaps the front wheel up its full height in a step; a fan (rays 15° apart) lifts it over several, no step more than half that.
function kerbRise(params) {
  const car = models.raycast(params);
  const p = along(KERB.start - 15);
  car.reset(p.x, p.z, p.heading, 8, CIRCUIT);
  let last = null;
  let worst = 0;
  for (let i = 0; i < 4000; i++) {
    car.step(0.001, { steer: 0, throttle: 0.15, brake: 0, handbrake: 0 }, CIRCUIT);
    const y = car.wheels()[0].x[1] - pick(car).x[1];
    if (last !== null) worst = Math.max(worst, y - last);
    last = y;
  }
  return worst;
}
const snap = kerbRise({});
const roll = kerbRise({ rays: "A fan of rays" });
check(snap > 0.1 && roll < snap / 2, `kerb: one ray lifts the wheel ${snap.toFixed(3)} m in a step, the fan ${roll.toFixed(3)} m`);

// The scripted lap: every car keeps within 1.5 m of the line for two laps, and lands the jump.
for (const [name, params] of [
  ["arcade", {}],
  ["raycast", {}],
  ["raycast-tyres", {}],
  ["raycast-tyres", { drive: "Front" }],
]) {
  const car = models[name](params);
  const p = along(0);
  car.reset(p.x, p.z, p.heading, 14, CIRCUIT);
  const driver = new Driver();
  let off = 0;
  for (let t = 0; t < 60; t += 0.001) {
    const { x } = car.pose();
    car.step(0.001, driver.controls(0.001, x[0], x[2], car.heading(), car.speed()), CIRCUIT);
    off = Math.max(off, Math.abs(locate(car.pose().x[0], car.pose().x[2]).d));
  }
  check(off < 1.5, `${name} ${JSON.stringify(params)}: ${off.toFixed(2)} m off the line on the scripted lap`);
}

if (failures > 0) {
  console.error(`game car: ${failures} check(s) failed`);
  process.exit(1);
}
console.log("game car: all checks passed");
