// Property tests of the Game Car Physics models (run by scripts/experiment-tests.sh):
// the shared tyre and drivetrain files are the canonical copies; a tumbling
// body keeps its energy and angular momentum; the cars rest at their
// springs' sag; a car in the air follows the ballistic arc; a braked car
// holds on a slope below the friction angle and slides above it; coasting
// never adds energy; the arcade car never turns harder than its grip; a
// fan of rays lifts a wheel onto a kerb gradually where one ray snaps it
// up; the scripted lap is driven cleanly by every car; every car's body
// points the way it heads and turns the way it is steered; and a raycast
// car that rolls over stays on top of the ground, which is drawn wherever
// it can drive.
import { readFileSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const { Body } = await import(`${root}/shared/rigid.ts`);
const { CAR, RIDE, SAG, G, Driver } = await import(`${root}/shared/car.ts`);
const { FLAT, CIRCUIT, DETAIL, along, locate, KERB, slope, STRAIGHT } = await import(`${root}/shared/terrain.ts`);
const { axisAngle, qmul, rotate } = await import(`${root}/shared/math.ts`);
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

// The ground: beyond the detailed grid the view draws, the hills have faded
// to the flat plain drawn round it (height 0, normal straight up), so a car
// driven off into the distance stays on drawn ground; within 15 m of the
// circuit's verges they are as they always were.
{
  let edge = 0;
  for (let k = -1; k <= 1; k += 0.05) {
    for (const [x, z] of [
      [DETAIL.x, k * DETAIL.z],
      [-DETAIL.x - 40, k * 300],
      [k * DETAIL.x, DETAIL.z],
      [k * 900, -DETAIL.z - 7],
    ]) {
      edge = Math.max(edge, Math.abs(CIRCUIT.height(x, z)), Math.abs(CIRCUIT.normal(x, z)[1] - 1));
    }
  }
  check(edge === 0, `the plain beyond the detailed ground is off flat by ${edge}`);
  let inner = 0;
  for (let x = -115; x <= 115; x += 2.5) {
    for (let z = -60; z <= 60; z += 2.5) {
      if (Math.abs(locate(x, z).d) < 9) continue;
      inner = Math.max(inner, Math.abs(CIRCUIT.height(x, z) - (0.8 * Math.sin(x / 19) * Math.sin(z / 23) + 0.3 * Math.sin((x + z) / 11))));
    }
  }
  check(inner === 0, `the hills round the circuit changed by ${inner} m`);
}

// Headings: + anticlockwise from above, forward (cos ψ, 0, −sin ψ). Placed
// at any heading, every car's body points that way and reports it; steered
// left, it turns anticlockwise, moves to its left, and its body points
// where it goes. (The arcade car's body once yawed the other way: steered
// left, it went left while its body and the chase camera turned right.
// Every start was along ±x, where the two agree, so nothing else showed it.)
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
for (const name of ["arcade", "raycast", "raycast-tyres"]) {
  for (const psi of [0.7, 2.0, -2.5]) {
    const car = models[name]({});
    car.reset(0, 0, psi, 10, FLAT);
    const f = rotate(car.pose().q, [1, 0, 0]);
    check(Math.hypot(f[0] - Math.cos(psi), f[1], f[2] + Math.sin(psi)) < 1e-9, `${name} placed at ${psi} rad points along ${f.map((v) => v.toFixed(3))}`);
    check(Math.abs(wrap(car.heading() - psi)) < 1e-9, `${name} placed at ${psi} rad reports a heading of ${car.heading().toFixed(3)}`);
    const start = car.pose().x;
    const left = [-Math.sin(psi), 0, -Math.cos(psi)];
    for (let i = 0; i < 1500; i++) car.step(0.001, { steer: -0.3, throttle: 0.3, brake: 0, handbrake: 0 }, FLAT);
    const before = car.pose().x;
    car.step(0.001, { steer: -0.3, throttle: 0.3, brake: 0, handbrake: 0 }, FLAT);
    const { x, q } = car.pose();
    const turned = wrap(car.heading() - psi);
    const aside = (x[0] - start[0]) * left[0] + (x[2] - start[2]) * left[2];
    const body = rotate(q, [1, 0, 0]);
    const going = Math.atan2(-(x[2] - before[2]), x[0] - before[0]);
    const pointing = Math.atan2(-body[2], body[0]);
    check(turned > 0.2 && aside > 1, `${name} from ${psi} rad steered left: turned ${turned.toFixed(2)} rad, moved ${aside.toFixed(2)} m to its left`);
    check(Math.abs(wrap(pointing - going)) < 0.15, `${name} from ${psi} rad steered left: its body points ${(wrap(pointing - going) * 57.3).toFixed(1)}° off where it goes`);
  }
}

// Rolled over, a raycast car stays on top of the ground. Its wheels are
// rays cast down its own axis, so once it is past its side they point at
// the sky; the body itself must meet the ground, or it falls through and
// keeps falling. Checked against the shell the view draws (the body's box
// and the cabin's roof), with 5 cm for the step's motion.
const SHELL = [];
for (const x of [-2.2, 2.2]) for (const y of [-0.25, 0.3]) for (const z of [-0.9, 0.9]) SHELL.push([x, y, z]);
for (const x of [-1.2, 0.9]) for (const z of [-0.8, 0.8]) SHELL.push([x, 0.75, z]);
/** How far the shell's deepest corner is under the ground (m; negative above it). */
function sunk(car, ground) {
  const { x, q } = car.pose();
  return Math.max(...SHELL.map((c) => {
    const p = rotate(q, c);
    return ground.height(x[0] + p[0], x[2] + p[2]) - (x[1] + p[1]);
  }));
}
const raycasts = [
  ["raycast", {}],
  ["raycast", { rays: "A fan of rays" }],
  ["raycast-tyres", {}],
];

// Dropped on its roof from 1.5 m with a little spin: it lands, comes to rest on the roof, and stays there.
for (const [name, params] of raycasts) {
  const car = models[name](params);
  car.reset(0, 0, 0.4, 0, FLAT);
  const b = car.body;
  b.q = qmul(b.q, axisAngle([1, 0, 0], Math.PI));
  b.x = [0, 2.25, 0];
  b.v = [1, 0, 0.5];
  b.w = [0.3, 0.4, 0.2];
  let worst = -Infinity;
  for (let i = 0; i < 6000; i++) {
    car.step(0.001, idle, FLAT);
    worst = Math.max(worst, sunk(car, FLAT));
  }
  const y = b.x[1];
  const still = Math.hypot(...b.v);
  check(worst < 0.05 && y > 0.6 && y < 0.8 && still < 0.05, `${name} ${JSON.stringify(params)} dropped on its roof: shell ${worst.toFixed(2)} m under the ground at worst, centre at ${y.toFixed(2)} m, moving at ${still.toFixed(2)} m/s`);
}

// Straight on at the banked end, flat out: the car leaves the circuit over
// the bank's outside edge, 2 m above the ground beyond it. Without the hull
// it rolled there and sank through the ground; with it, its bumper meets
// the embankment and it lands on its wheels.
for (const [name, params] of raycasts) {
  const car = models[name](params);
  const p = along(STRAIGHT / 2 - 15);
  car.reset(p.x, p.z, p.heading, 22, CIRCUIT);
  let worst = -Infinity;
  for (let i = 0; i < 10000; i++) {
    car.step(0.001, { steer: 0, throttle: 1, brake: 0, handbrake: 0 }, CIRCUIT);
    worst = Math.max(worst, sunk(car, CIRCUIT));
  }
  check(worst < 0.05, `${name} ${JSON.stringify(params)} straight off the banked end: shell ${worst.toFixed(2)} m under the ground at worst`);
}

// Thrown about round the banked end (random steering, throttle, brakes and
// handbrake, a seeded generator): cutting its inside edge or running off its
// outside rolls cars over, and every one of them stays on top of the ground.
for (const [name, params] of raycasts.filter(([, p]) => !p.rays)) {
  let worst = -Infinity;
  for (let run = 0; run < 6; run++) {
    let seed = 1 + run * 7919;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const car = models[name](params);
    const p = along(STRAIGHT / 2 - 20 + random() * 60);
    car.reset(p.x, p.z, p.heading, 14, CIRCUIT);
    let c = idle;
    let next = 0;
    for (let i = 0; i < 12000; i++) {
      if (i * 0.001 >= next) {
        next = i * 0.001 + 0.3 + random() * 1.5;
        c = { steer: random() < 0.3 ? 0 : random() < 0.5 ? -1 : 1, throttle: random() < 0.7 ? 1 : 0, brake: random() < 0.1 ? 1 : 0, handbrake: random() < 0.15 ? 1 : 0 };
      }
      car.step(0.001, c, CIRCUIT);
      worst = Math.max(worst, sunk(car, CIRCUIT));
    }
  }
  check(worst < 0.05, `${name} thrown about the banked end: shell ${worst.toFixed(2)} m under the ground at worst`);
}

if (failures > 0) {
  console.error(`game car: ${failures} check(s) failed`);
  process.exit(1);
}
console.log("game car: all checks passed");
