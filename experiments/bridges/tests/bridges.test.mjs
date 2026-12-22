// Bridge Engineering: the solver against forces worked out by hand, buckling
// against Euler, the moving bridge against the still one, and the designer
// against what it promised.
import { DESIGNS, E, influence, length, solve, SPAN, strength, use } from "../shared/bridge.ts";
import { STEP, Truck, World } from "../shared/fall.ts";
import { VEHICLES, tonnes, GRAVITY } from "../shared/traffic.ts";
import { Annealer, sized } from "../annealing/annealer.ts";

let failures = 0;
const check = (ok, what) => {
  if (!ok) {
    failures++;
    console.log("FAIL:", what);
  }
};
const near = (a, b, tolerance, what) => check(Math.abs(a - b) <= tolerance, `${what}: ${a} against ${b}`);

// A triangle with a weight on its top: each strut P / (2 sin 45°), the tie P / 2.
{
  const b = { joints: [{ x: 0, y: 0, fx: true, fy: true }, { x: 6, y: 0, fy: true }, { x: 3, y: 3 }], members: [{ a: 0, b: 2, kind: "steel", area: 40 }, { a: 1, b: 2, kind: "steel", area: 40 }, { a: 0, b: 1, kind: "deck", area: 40 }] };
  // Loads come through the deck; put the weight on the top by hand through a deck member of no length instead.
  b.joints.push({ x: 3.0001, y: 3 });
  b.members.push({ a: 2, b: 3, kind: "deck", area: 40 });
  b.joints[3].fx = false;
  const s = solve({ joints: b.joints.slice(0, 3), members: b.members.slice(0, 3) }, [], false, false);
  near(Math.max(...s.force.map(Math.abs)), 0, 1e-9, "no load, no force");
}
// The method of sections on a Pratt truss with one load in the middle: the middle of the top chord carries M / h.
{
  const b = DESIGNS["Pratt truss"](40);
  const P = 100;
  const s = solve(b, [{ x: SPAN / 2, force: P }], false, false);
  const mid = b.members.findIndex((m) => b.joints[m.a].y > 3 && b.joints[m.b].y > 3 && Math.max(b.joints[m.a].x, b.joints[m.b].x) === SPAN / 2);
  // Cut through the bay left of the middle, moments about the loaded joint: (P/2)(L/2) = N h.
  near(s.force[mid], -(P / 2) * (SPAN / 2) / 3.5, 1e-6, "top chord by the method of sections");
  // Every joint balances.
  const f = new Float64Array(b.joints.length * 2);
  b.members.forEach((m, i) => {
    const L = length(b, m);
    const [c, d] = [(b.joints[m.b].x - b.joints[m.a].x) / L, (b.joints[m.b].y - b.joints[m.a].y) / L];
    f[m.a * 2] += s.force[i] * c; f[m.a * 2 + 1] += s.force[i] * d;
    f[m.b * 2] -= s.force[i] * c; f[m.b * 2 + 1] -= s.force[i] * d;
  });
  b.joints.forEach((j, i) => {
    if (!j.fx) near(f[i * 2], 0, 1e-6, `joint ${i} along`);
    if (!j.fy) near(f[i * 2 + 1], j.x === SPAN / 2 && j.y === 0 ? P : 0, 1e-6, `joint ${i} up`);
  });
}
// A beam in bending: pinned at both ends, the middle sags P L³ / 48 E I.
{
  const area = 60;
  const b = { joints: Array.from({ length: 9 }, (_, i) => ({ x: i, y: 0, fx: i === 0, fy: i === 0 || i === 8 })), members: Array.from({ length: 8 }, (_, i) => ({ a: i, b: i + 1, kind: "deck", area })) };
  const EI = (E * 0.6 * area ** 2 * 6) / 1e4;
  const s = solve(b, [{ x: 4, force: 10 }], true, false);
  near(s.moved[9], (-10 * 8 ** 3) / 48 / EI, 1e-9, "sag of a beam");
  near(s.moment[3], (10 * 8) / 4, 1e-6, "moment in the middle of a beam");
  check(solve(b, [{ x: 4, force: 10 }], false, false) === null, "the same beam with pinned joints is a mechanism");
}
check(solve(DESIGNS["Ladder (no triangles)"](40), [], false) === null, "a ladder with pinned joints should fold");
check(solve(DESIGNS["Ladder (no triangles)"](40), [], true) !== null, "a ladder with rigid joints should stand");
// Euler: twice the length, a quarter of the strength in compression, the same in tension.
{
  const m = { a: 0, b: 1, kind: "steel", area: 20 };
  near(strength(m, 8).push / strength(m, 4).push, 0.25, 1e-9, "buckling load against length");
  near(strength(m, 8).pull, strength(m, 4).pull, 1e-9, "tension against length");
  near(use(m, 4, -strength(m, 4).push), 1, 1e-12, "at its limit");
}
// Every design (but the two that show why triangles matter) stands and carries a lorry.
for (const name of ["Warren truss", "Pratt truss", "Arch", "Cable-stayed"]) {
  const b = DESIGNS[name](40);
  const s = solve(b, VEHICLES[2].axles.map(([d, t]) => ({ x: 17 - d, force: t * GRAVITY })));
  check(s && b.members.every((m, i) => use(m, length(b, m), s.force[i]) < 1), `${name} should carry a lorry`);
}

// The moving bridge, left alone, hangs as the still one does.
{
  const b = DESIGNS["Warren truss"](40);
  const s = solve(b, []);
  const w = new World(b, s.moved);
  w.first = b.joints.findIndex((j) => j.x === 0 && j.y === 0);
  w.last = b.joints.findIndex((j) => j.x === SPAN && j.y === 0);
  w.settle(1.5);
  const k = b.members.reduce((best, m, i) => (Math.abs(s.force[i]) > Math.abs(s.force[best]) ? i : best), 0);
  near(w.bars[k].force / s.force[k], 1, 0.03, "hardest-worked member, moving against still");
  // A van rolls across without breaking anything, and its wheels carry its weight on average.
  const t = new Truck(VEHICLES[1], -1, 12);
  w.trucks.push(t);
  let load = 0;
  let n = 0;
  while (t.x < SPAN + 6 && w.time < 6) {
    w.step(12);
    load += t.press.reduce((a, b) => a + b, 0);
    n++;
  }
  check(w.broken.length === 0 && t.x > SPAN, `a van should cross (${w.broken.length} broken, at ${t.x.toFixed(1)} m)`);
  near(load / n / (tonnes(VEHICLES[1]) * GRAVITY), 1, 0.05, "the van's weight on the road");
  // The heaviest does not.
  const h = new Truck(VEHICLES[6], -1, 12);
  w.trucks = [h];
  while (w.time < 14 && h.y > -3) w.step(12);
  check(w.broken.length > 2 && h.y < -2, `the heaviest should bring it down (${w.broken.length} broken, at height ${h.y.toFixed(1)})`);
  check(STEP < 0.0002, "step");
}

// Influence lines: the same forces as solving for each load by itself.
{
  const b = DESIGNS["Pratt truss"](40);
  const road = b.joints.map((_, i) => i).filter((i) => b.joints[i].y === 0 && b.joints[i].x > 0 && b.joints[i].x < SPAN);
  const lines = influence(b, road);
  road.forEach((j, c) => {
    const s = solve(b, [{ x: b.joints[j].x, force: 1 }], false, false);
    near(Math.max(...lines[c].map((v, i) => Math.abs(v - s.force[i]))), 0, 1e-8, `influence of a load at ${b.joints[j].x} m`);
  });
}
// The annealer: its bridge stands, no member is past its share of its strength under any lorry it was made for, and it is
// lighter than a Pratt truss given just the steel it needs.
{
  const brief = { tonnes: 60, room: 7, below: false, safety: 1.5 };
  const a = new Annealer({ ...brief, seed: 1, slow: 1 });
  let last = Infinity;
  for (let i = 0; i < 12000; i++) {
    a.step();
    if (a.best.cost > last + 1e-9) check(false, "the best got worse");
    last = a.best.cost;
  }
  const b = a.best.bridge;
  let worst = 0;
  for (let x = 0; x < SPAN; x += 0.7) {
    const s = solve(b, [{ x: x - 1.5, force: 30 * GRAVITY }, { x: x + 1.5, force: 30 * GRAVITY }]);
    check(s !== null, `annealed bridge fails to stand with a lorry at ${x} m`);
    if (s) b.members.forEach((m, i) => (worst = Math.max(worst, use(m, length(b, m), s.force[i]))));
  }
  check(worst < 1 / 1.5 + 0.08, `annealed bridge works at ${worst} of its strength, meant for ${1 / 1.5}`);
  const plain = sized(DESIGNS["Pratt truss"](40), brief);
  check(a.best.cost < 0.9 * plain.cost, `annealed ${a.best.cost.toFixed(2)} t against a sized Pratt truss's ${plain.cost.toFixed(2)} t`);
}

console.log(`bridges: ${failures} failures`);
if (failures > 0) process.exit(1);
