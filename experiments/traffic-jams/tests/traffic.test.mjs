// Phantom jams: every model against its own stability theory, the fluid
// against conservation and the straight line of its waves, the automaton
// against what its rules must give without chance.
import { Cells } from "../cellular-automaton/cells.ts";
import { CAR, content, CRUISE, drive, HUMAN, kinds, RingRoad } from "../drivers/idm.ts";
import { Gas, ROAD, steady, wanted } from "../jamitons/gas.ts";
import { breaks, Line, slope, suits, TASTE } from "../optimal-velocity/bando.ts";
import { calm } from "../shared/road.ts";

let failures = 0;
const check = (ok, what) => {
  if (!ok) {
    failures++;
    console.log("FAIL:", what);
  }
};
const near = (a, b, tolerance, what) => check(Math.abs(a - b) <= tolerance, `${what}: ${a} against ${b}`);

// ---- Drivers
{
  const L = 230;
  const settle = (n, who, careless, seconds = 500) => {
    const r = new RingRoad(L, n, who, HUMAN, CRUISE, careless, 3);
    for (let t = 0; t < seconds; t += 0.05) r.step(0.05);
    return r;
  };
  for (const n of [12, 14, 18, 22]) {
    const gap = L / n - CAR;
    const v = content(HUMAN, gap);
    near(drive(HUMAN, gap, 0, v), 0, 1e-6, "contentment is standing still in speed");
    const theory = calm((g, o, w) => drive(HUMAN, g, o, w), gap, v) > 0;
    // With hardly any carelessness, only what grows by itself is seen.
    const r = settle(n, kinds(n, 0, false), 0.001, 900);
    check(theory === r.spread() < 0.2, `${n} cars: theory says ${theory ? "calm" : "jam"}, speeds spread ${r.spread()}`);
  }
  const people = settle(22, kinds(22, 0, false), 0.15);
  const cruise = settle(22, kinds(22, 22, false), 0.15);
  check(people.v.some((v) => v < 0.1), "Sugiyama's 22 cars: someone comes to a stand");
  check(cruise.spread() < 1e-3 && cruise.mean() > 1.2 * people.mean(), "with cruise control all flow, and faster on average");
  for (const r of [people, cruise]) for (let i = 0; i < r.count; i++) check(r.gap(i) > 0, "no one is hit");
  // The jam runs backwards: speeds round the road, matched with themselves five seconds later.
  const field = (r) => {
    const f = Array.from({ length: L }, (_, at) => {
      let [best, far] = [0, Infinity];
      r.x.forEach((x, i) => {
        const d = Math.min(Math.abs(x - at), L - Math.abs(x - at));
        if (d < far) [best, far] = [i, d];
      });
      return r.v[best];
    });
    const mean = f.reduce((x, y) => x + y, 0) / L;
    return f.map((v) => v - mean);
  };
  const match = new Float64Array(121);
  for (let k = 0; k < 20; k++) {
    const before = field(people);
    for (let j = 0; j < 100; j++) people.step(0.05);
    const after = field(people);
    for (let s = -60; s <= 60; s++) for (let i = 0; i < L; i++) match[s + 60] += before[i] * after[(i + s + L) % L];
  }
  const speed = (match.indexOf(Math.max(...match)) - 60) / 5;
  check(speed < -2.5 && speed > -5, `the jam runs backwards at ${speed} m/s`);
  check(kinds(22, 5, true).filter((k) => k === "cruise").length >= 4 && kinds(22, 0, true)[0] === "steady", "kinds are dealt out");
}

// ---- Optimal velocity
{
  near((suits(TASTE, 25.001) - suits(TASTE, 24.999)) / 0.002, slope(TASTE, 25), 1e-4, "slope of the wanted speed");
  const range = breaks(TASTE, 2);
  near(2 * slope(TASTE, range[0]), 2, 1e-9, "edge of breaking up");
  const after = (n, kappa) => {
    const l = new Line(n, 1500, kappa);
    for (let t = 0; t < 1500; t += 0.1) l.step(0.1);
    return l;
  };
  check(after(60, 1.7).spread() > 5, "too slow to answer: a jam");
  check(after(60, 2.8).spread() < 0.01, "quick enough: none");
  check(after(120, 1.7).spread() < 0.01, "very dense: none either");
  const l = after(60, 2);
  let total = 0;
  for (let i = 0; i < 60; i++) total += l.headway(i);
  near(total, 1500, 1e-6, "headways add up to the road");
}

// ---- Cells
{
  // Without chance the flow is exactly min(ρ v, 1 − ρ) a step.
  for (const n of [50, 100, 300]) {
    const c = new Cells(600, n, 5, 0, 0);
    for (let i = 0; i < 1500; i++) c.step();
    near(c.flow() / 3600, Math.min((n / 600) * 5, 1 - n / 600), 1e-9, `flow of ${n} cars that never dawdle`);
  }
  const c = new Cells(600, 100, 5, 0.2, 0.5);
  for (let i = 0; i < 2000; i++) {
    c.step();
    if (i % 100 === 0) check(new Set(c.at).size === 100, "one car a cell");
  }
  check(c.v.some((v) => v === 0), "dawdlers make jams");
  // Two minds: at this crowding even flow lasts a long while, and so does a jam.
  const even = new Cells(1000, 110, 5, 0.01, 0.6, 5);
  const jam = new Cells(1000, 110, 5, 0.01, 0.6, 5);
  jam.at.forEach((_, i) => (jam.at[i] = i));
  jam.v.fill(0);
  let [a, b] = [0, 0];
  for (let i = 0; i < 1500; i++) {
    even.step();
    jam.step();
    if (i >= 1000) [a, b] = [a + even.flow() / 500, b + jam.flow() / 500];
  }
  check(a > 1.1 * b, `the same road, two flows: ${a} and ${b}`);
}

// ---- The fluid
{
  const road = { ...ROAD, stiff: 4 };
  const gas = new Gas(road, 2000, 0.55 * road.full, 300);
  const cars = gas.cars();
  gas.run(1200);
  near(gas.cars() / cars, 1, 1e-10, "no car is lost");
  check(steady(road, 0.55 * road.full) < 0 && Math.max(...gas.rho) > 1.4 * Math.min(...gas.rho), "even flow breaks up where theory says");
  // A steady wave: flow against crowding is a straight line, sloping as the wave runs.
  const line = (g) => {
    const q = Array.from(g.rho, (r, i) => r * g.speed(i));
    const [mr, mq] = [g.rho.reduce((a, b) => a + b, 0) / g.n, q.reduce((a, b) => a + b, 0) / g.n];
    let [rr, rq, off] = [0, 0, 0];
    g.rho.forEach((r, i) => {
      rr += (r - mr) ** 2;
      rq += (r - mr) * (q[i] - mq);
    });
    g.rho.forEach((r, i) => (off += (q[i] - mq - (rq / rr) * (r - mr)) ** 2 / g.n));
    return { slope: rq / rr, off: Math.sqrt(off) / mq };
  };
  const { slope: chord, off } = line(gas);
  check(off < 0.05, `points lie on a line, to ${off} of the flow`);
  const before = gas.rho.slice();
  gas.run(20);
  let [best, most] = [0, -Infinity];
  for (let s = -60; s <= 60; s++) {
    let c = 0;
    for (let i = 0; i < 300; i++) c += before[i] * gas.rho[(i + s + 300) % 300];
    if (c > most) [best, most] = [s, c];
  }
  near((best * gas.dx) / 20, chord, 0.6, "the wave runs at the line's slope");
  check(chord < 0, "and backwards");
  const calmRoad = { ...ROAD, stiff: 14 };
  const flat = new Gas(calmRoad, 2000, 0.55 * ROAD.full, 300);
  flat.run(600);
  check(steady(calmRoad, 0.55 * ROAD.full) > 0 && Math.max(...flat.rho) < 1.001 * Math.min(...flat.rho), "watchful drivers smooth it out");
  check(wanted(ROAD, 0) === ROAD.free && wanted(ROAD, ROAD.full) === 0, "speeds of an empty and a full road");
}

console.log(`traffic-jams: ${failures} failures`);
if (failures > 0) process.exit(1);
