// Property tests of the soft-body cars (run by scripts/experiment-tests.sh):
// the beams bend, break, push and follow their input as BeamNG's do; a
// dropped car accounts for every joule; a car at rest stands on loads that
// add to its weight; each car is stable at 2000 steps a second and blows up
// at 500; one node wheel on a tyre rig grips like a tyre; the pressure sets
// the contact patch, and soft tyres burst on the kerb; the crumple zone
// takes the wall and the cabin keeps its shape; the pole stops the car and
// bends its suspension. Also that the copied shared files match their
// originals.

import { readFileSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const { NodeBeam, SUPPORT, HYDRO, G } = await import(`${root}/shared/nodebeam.ts`);
const { RUNS, POLE, collide, contactEnergy, inside } = await import(`${root}/shared/course.ts`);
const { Driver, IDLE } = await import(`${root}/shared/controls.ts`);
const { frameOf } = await import(`${root}/shared/body.ts`);
const { NodeCar } = await import(`${root}/shared/corners.ts`);
const { NodeWheel, PLAIN, PRESSURE, PSI } = await import(`${root}/shared/wheel.ts`);
const make = {};
for (const m of ["ray-wheels", "node-wheels", "pressure-wheels"]) make[m] = (await import(`${root}/${m}/model.ts`)).make;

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

// --- The beams. Two nodes in space (no ground: far above it), one beam.
function pair(spec, length = 1) {
  const nb = new NodeBeam();
  nb.node([0, 100, 0], 1);
  nb.node([length, 100, 0], 1);
  nb.beam(0, 1, spec);
  nb.finish();
  return nb;
}
function pullTo(nb, x) {
  nb.x[3] = x;
  nb.clear();
  nb.beamForces();
  return nb.force[0];
}
{
  // Past its deform force it flows: the force holds at the limit and the
  // rest length moves; let go and it keeps its new length.
  const nb = pair({ spring: 1e5, damp: 0, deform: 2000, strength: 1e9 });
  const held = pullTo(nb, 1.05);
  check(Math.abs(held - 2000) < 1e-6, `a yielding beam held ${held} N, not its 2000 N deform force`);
  check(Math.abs(nb.rest[0] - (1.05 - 2000 / 1e5)) < 1e-12, "a yielding beam's rest length did not move to hold its force");
  check(Math.abs(pullTo(nb, nb.rest[0])) < 1e-9 && nb.rest[0] > 1.02, "a bent beam did not keep its new length");
  // Past its strength it breaks and carries nothing.
  const weak = pair({ spring: 1e5, damp: 0, strength: 3000 });
  pullTo(weak, 1.05);
  check(weak.broken[0] === 1 && weak.force[0] === 0, "a beam pulled past its strength did not break");
  pullTo(weak, 1.2);
  check(weak.f[0] === 0 && weak.f[3] === 0, "a broken beam still carries force");
  // A support beam only pushes; a hydro's length follows its input.
  const support = pair({ spring: 1e5, damp: 0, kind: SUPPORT, precompression: 0.9 });
  check(pullTo(support, 0.95) === 0 && pullTo(support, 0.85) < 0, "a support beam pulled, or did not push when squeezed past its gap");
  const hydro = pair({ spring: 1e5, damp: 0, kind: HYDRO, hydro: 0.1 });
  hydro.input = 1;
  check(Math.abs(pullTo(hydro, 1.1)) < 1e-9 && pullTo(hydro, 1) < 0, "a hydro's rest length does not follow its input");
}

// --- A car built on its node wheels 0.4 m above its height and dropped,
// brakes on (or the gearbox's idle would creep it along): every joule is
// accounted for (the drop's energy goes to damping and friction, nothing
// is made), and it comes to rest on loads that add up to its weight.
{
  const car = new NodeCar([-300, 0.4, 0], "Rear", PLAIN, "drop");
  car.finish(0, 0);
  const nb = car.nb;
  const start = nb.total(contactEnergy(nb));
  const drop = nb.mass() * G * 0.4;
  const held = { ...IDLE, brake: 1 };
  let worst = 0;
  for (let i = 0; i < 6000; i++) {
    car.step(1 / 2000, held);
    worst = Math.max(worst, Math.abs(nb.total(contactEnergy(nb)) - start));
  }
  check(worst < 0.05 * drop, `drop: the energy account drifted by ${worst.toFixed(0)} J of the drop's ${drop.toFixed(0)} J`);
  let load = 0;
  for (let i = 0; i < nb.nodes; i++) {
    const hit = inside(nb.x[3 * i], nb.x[3 * i + 1], nb.x[3 * i + 2]);
    if (hit) load += nb.m[i] * 700 * 700 * hit.depth * hit.n[1];
  }
  check(Math.abs(load / (nb.mass() * G) - 1) < 0.01, `at rest the ground carries ${load.toFixed(0)} N of the car's ${(nb.mass() * G).toFixed(0)} N`);
}
{
  // The ray car: its struts and any scraping node carry its weight.
  const car = make["ray-wheels"]({ run: "Free drive" });
  for (let i = 0; i < 2000; i++) car.step(1 / 2000, { ...IDLE, brake: 1 });
  const nb = car.nb;
  const loads = car.info()[2].match(/[\d.]+/g).map(Number).reduce((s, v) => s + v, 0) * 1000;
  check(Math.abs(loads / (nb.mass() * G) - 1) < 0.02, `the ray car's wheel loads add to ${loads.toFixed(0)} N of its ${(nb.mass() * G).toFixed(0)} N`);
}

// --- Stability: the first two seconds of the run (including the kerb) at
// 2000 steps a second are stable for all three; at 500 every one blows up.
function drive(model, params, seconds, hz = 2000, each = () => {}) {
  const car = make[model](params);
  const run = RUNS[params.run ?? "Kerb, ramp and wall"];
  const driver = new Driver(run);
  const dt = 1 / hz;
  for (let t = 0; t < seconds && !car.blown; t += dt) {
    const f = frameOf(car.nb, car.body);
    car.step(dt, driver.controls(dt, f.centre, f.forward, car.speed(), car.crashed(), car.grounded() === 0));
    each(car);
  }
  return car;
}
for (const model of Object.keys(make)) {
  check(!drive(model, {}, 2.5).blown, `${model} blew up at 2000 Hz`);
  check(drive(model, {}, 1, 500).blown, `${model} did not blow up at 500 Hz`);
}

// --- One plain node wheel on a tyre rig: the hub carried along at 10 m/s
// under 3400 N, the tread held at a slip ratio by a torque or the hub moved
// at a slip angle; the ground's force on the wheel, averaged once settled.
function rig({ spec = PLAIN, kappa = null, alpha = 0, free = null, secs = 1.2, speed = 10 }) {
  const nb = new NodeBeam();
  const R = spec.radius;
  const x0 = -600;
  const hubMass = 12;
  const load = 3400;
  const hi = nb.node([x0, R, -spec.width / 2], hubMass, 0);
  const ho = nb.node([x0, R, spec.width / 2], hubMass, 0);
  nb.beam(hi, ho, { spring: 2e6, damp: 100 });
  const wheel = new NodeWheel(nb, hi, ho, [x0, R, 0], [0, 0, 1], [0, 1, 0], 1, spec);
  nb.finish();
  const dt = 1 / 2000;
  const a = (alpha * Math.PI) / 180;
  const vx = speed * Math.cos(a);
  const vz = speed * Math.sin(a);
  for (const i of [hi, ho, ...wheel.tread]) {
    nb.v[3 * i] = vx;
    nb.v[3 * i + 2] = vz;
  }
  for (const i of wheel.tread) {
    nb.v[3 * i] += (vx / R) * (nb.x[3 * i + 1] - R);
    nb.v[3 * i + 1] = (-vx / R) * (nb.x[3 * i] - x0);
  }
  const target = kappa === null ? null : (1 + kappa) * free;
  let integral = 0;
  let fx = 0;
  let fy = 0;
  let sag = 0;
  let patch = 0;
  let n = 0;
  for (let s = 0; s * dt < secs; s++) {
    const t = s * dt;
    nb.clear();
    nb.beamForces();
    wheel.air(nb, dt);
    nb.push(hi, 0, -(load / 2 - hubMass * G), 0);
    nb.push(ho, 0, -(load / 2 - hubMass * G), 0);
    if (target !== null) {
      const e = target - wheel.spin(nb);
      integral += e * dt;
      wheel.torque(nb, wheel.inertia * (e / 0.01 + integral / 0.0004), []);
    }
    collide(nb, dt);
    nb.integrate(dt);
    // The axle is held level; the hub carried at its speed; what that took is the tyre's force.
    const y = (nb.x[3 * hi + 1] + nb.x[3 * ho + 1]) / 2;
    const vy = (nb.v[3 * hi + 1] + nb.v[3 * ho + 1]) / 2;
    let cx = 0;
    let cz = 0;
    for (const h of [hi, ho]) {
      cx += (hubMass * (vx - nb.v[3 * h])) / dt;
      cz += (hubMass * (vz - nb.v[3 * h + 2])) / dt;
      nb.x[3 * h] = x0 + vx * (t + dt);
      nb.x[3 * h + 1] = y;
      nb.x[3 * h + 2] = (h === hi ? -1 : 1) * (spec.width / 2) + vz * (t + dt);
      nb.v[3 * h] = vx;
      nb.v[3 * h + 1] = vy;
      nb.v[3 * h + 2] = vz;
    }
    if (t > secs / 2) {
      fx -= cx;
      fy += cz;
      sag += R - y;
      patch += wheel.patch(nb).length;
      n++;
    }
  }
  const total = load + 2 * spec.rays * spec.treadMass * G;
  return { mux: fx / n / total, muy: fy / n / total, spin: wheel.spin(nb), patch: patch / n, sag: sag / n };
}
{
  const freeRun = rig({});
  check(freeRun.mux < -0.005 && freeRun.mux > -0.06, `node wheel: rolling resistance ${(-freeRun.mux * 100).toFixed(1)}% of the load`);
  const pulling = rig({ kappa: 0.1, free: freeRun.spin });
  check(pulling.mux > 0.85 && pulling.mux < 1.12, `node wheel: at 10% slip it pulls ${pulling.mux.toFixed(2)} of its load, not about μ = 1`);
  const gentle = rig({ kappa: 0.02, free: freeRun.spin });
  check(gentle.mux > 0.1 && gentle.mux < pulling.mux, `node wheel: at 2% slip it pulls ${gentle.mux.toFixed(2)}`);
  // Sideways: a rise to about 0.7 of the load near 4 to 8 degrees, then less.
  const turning = rig({ alpha: 4 });
  check(turning.muy > 0.55 && turning.muy < 1.12, `node wheel: at 4° it pushes ${turning.muy.toFixed(2)} of its load sideways`);
  const slight = rig({ alpha: 1 });
  check(slight.muy > 0.1 && slight.muy < turning.muy, `node wheel: at 1° it pushes ${slight.muy.toFixed(2)} sideways`);

  // The pressure, standing still: softer tyres sag further and lay more tread on the ground.
  const soft = rig({ spec: { ...PRESSURE, pressure: 15 * PSI }, speed: 0.001, secs: 1 });
  const hard = rig({ spec: { ...PRESSURE, pressure: 45 * PSI }, speed: 0.001, secs: 1 });
  check(soft.sag > hard.sag && soft.patch > hard.patch, `pressure: 15 psi sags ${soft.sag.toFixed(4)} m on ${soft.patch.toFixed(1)} nodes, 45 psi ${hard.sag.toFixed(4)} m on ${hard.patch.toFixed(1)}`);
}

// --- Soft tyres burst on the kerb at 55 km/h; at 30 psi they do not.
{
  const soft = drive("pressure-wheels", { pressure: 20 }, 3);
  const firm = drive("pressure-wheels", { pressure: 30 }, 3);
  check(soft.corners4.some((c) => c.wheel.burst), "20 psi tyres did not burst on the kerb");
  check(firm.corners4.every((c) => !c.wheel.burst), "30 psi tyres burst on the kerb");
}

// --- The wall: the crumple zone takes the hit, the energy account holds,
// and the cabin keeps its shape.
{
  let drift = 0;
  const car = drive("node-wheels", {}, 10, 2000, (c) => {
    drift = Math.max(drift, Math.abs(c.created));
  });
  const nb = car.nb;
  check(!car.blown && nb.energy.plastic > 60000, `the wall: ${(nb.energy.plastic / 1000).toFixed(0)} kJ bent for good`);
  check(drift < 5000, `the wall: the energy account drifted by ${(drift / 1000).toFixed(1)} kJ`);
  const b = car.body;
  const length = (i, j) => Math.hypot(nb.x[3 * i] - nb.x[3 * j], nb.x[3 * i + 1] - nb.x[3 * j + 1], nb.x[3 * i + 2] - nb.x[3 * j + 2]);
  const cabin = length(b.floor[3][0], b.floor[7][0]);
  check(Math.abs(cabin / 1.8 - 1) < 0.03, `the wall: the cabin's floor is ${cabin.toFixed(3)} m long, not 1.8 m`);
  const nose = length(b.floor[7][0], b.floor[10][0]);
  check(nose < 1.3 - 0.2, `the wall: the front crushed to ${nose.toFixed(2)} m of its 1.3 m`);
}

// --- The pole stops the car before its middle reaches it. Clipped with
// the front wheel, it bends that corner of the beam suspension, and with
// the wheel let go the car pulls to one side; the ray car cannot bend there
// and runs straight.
{
  const car = drive("node-wheels", { run: "Into the pole" }, 8);
  const f = frameOf(car.nb, car.body);
  check(f.centre[0] < POLE.x - 1, `the pole: the car's middle reached x = ${f.centre[0].toFixed(2)} m (the pole is at ${POLE.x} m)`);
  for (const [model, pulls] of [
    ["node-wheels", true],
    ["ray-wheels", false],
  ]) {
    let hit = null;
    let then = null;
    const clipped = drive(model, { run: "Clip the pole" }, 10, 2000, (c) => {
      if (hit === null && c.crashed()) hit = c.time;
      if (hit !== null && then === null && c.time > hit + 2) {
        const g = frameOf(c.nb, c.body);
        then = [Math.atan2(g.forward[2], g.forward[0]), c.time];
      }
    });
    const g = frameOf(clipped.nb, clipped.body);
    const rate = then ? (((Math.atan2(g.forward[2], g.forward[0]) - then[0]) * 180) / Math.PI / (clipped.time - then[1])) : 0;
    if (pulls) check(hit !== null && Math.abs(rate) > 3 && /bent at/.test(clipped.info()[2]), `clipping the pole: the node-wheel car turns ${rate.toFixed(2)}°/s hands off (${clipped.info()[2]})`);
    else check(hit !== null && Math.abs(rate) < 0.5, `clipping the pole: the ray car turns ${rate.toFixed(2)}°/s hands off`);
  }
}

if (failures > 0) {
  console.error(`soft-body car: ${failures} check(s) failed`);
  process.exit(1);
}
console.log("soft-body car: all checks passed");
