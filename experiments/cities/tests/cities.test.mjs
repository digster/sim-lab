// Cities: paths that save ground at the price of a detour, money that is all
// spent, streets that hang together, and a town whose sums are right.
import { N, ROAD, Town, HOME, WORK, WATER } from "../growth/town.ts";
import { Market, reach, W as MW, H as MH } from "../land-market/market.ts";
import { Ground, H, LAWNS, W } from "../paths/ground.ts";
import { Town as Network } from "../streets/network.ts";

let failures = 0;
const check = (ok, what) => {
  if (!ok) {
    failures++;
    console.log("FAIL:", what);
  }
};
const near = (a, b, tolerance, what) => check(Math.abs(a - b) <= tolerance, `${what}: ${a} against ${b}`);

// ---- Paths
{
  const habits = { people: 120, draw: 0, notice: 8, wear: 0.03, heals: 500 };
  const run = (draw, pond = false) => {
    const g = new Ground(LAWNS["Six gates"], 120, 1);
    if (pond) for (let y = 40; y < 80; y++) for (let x = 80; x < 112; x++) g.shut[y * W + x] = 1;
    for (let i = 0; i < 6000; i++) g.step({ ...habits, draw });
    return g;
  };
  const plain = run(0);
  const social = run(1.5);
  near(plain.detour, 1, 0.02, "undrawn, everyone goes straight");
  check(social.detour > 1.1 && social.detour < 1.7, `drawn, they go round a little: ${social.detour}`);
  check(social.bare() < plain.bare(), `and wear less ground: ${social.bare()} against ${plain.bare()}`);
  const pond = run(1.5, true);
  let wet = 0;
  for (let i = 0; i < pond.count; i++) if (pond.shut[Math.floor(pond.y[i]) * W + Math.floor(pond.x[i])]) wet++;
  check(wet === 0 && pond.trips > 100, "nobody walks through a pond, and all get across");
  check(plain.x.every((v) => v > 0 && v < W) && plain.y.every((v) => v > 0 && v < H), "all stay on the lawn");
}
// ---- The market
{
  // The quick sum is the slow one.
  const f = new Float64Array(MW * MH);
  f[20 * MW + 30] = 2;
  f[50 * MW + 90] = 1;
  const out = new Float64Array(MW * MH);
  reach(f, 0.1, out);
  near(out[25 * MW + 40], 2 * Math.exp(-0.1 * 15) + Math.exp(-0.1 * 75), 1e-12, "reach along streets");
  const terms = { size: 1.2, travel: 0.1, dear: 0.6, mind: 0.6, quick: 0.1 };
  const m = new Market(1);
  for (let i = 0; i < 600; i++) m.step(terms);
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  near(sum(m.homes) / m.people, 1, 1e-6, "nobody is lost in moving");
  const spent = sum(m.takings);
  m.step(terms);
  near(spent / m.people, 1, 0.01, "all money is spent in shops");
  const count = (over) => {
    const q = new Market(1);
    for (let i = 0; i < 900; i++) q.step({ ...terms, ...over });
    return q.centres().length;
  };
  check(count({ size: 0.9 }) === 0, "if size does not draw, no centres");
  check(count({ travel: 0.05 }) < count({ travel: 0.2 }), "cheap travel, fewer centres");
  check(count({ size: 1.5 }) < 0.4 * count({}), "a strong pull leaves few");
  const wet = new Market(1, true);
  for (let i = 0; i < 100; i++) wet.step(terms);
  for (let i = 0; i < MW * MH; i++) if (wet.wet[i]) check(wet.homes[i] === 0 && wet.shops[i] === 0, "nothing stands in the water");
}
// ---- Streets
{
  const t = new Network(1);
  for (let i = 0; i < 200; i++) {
    t.settle({ access: 1, choosy: 3 });
    for (let k = 0; k < 4; k++) t.build();
    if (i % 20 === 0) t.traffic(20);
  }
  for (let k = 0; k < 80; k++) t.build();
  check(t.houses.length > 180 && t.houses.every((h) => h.joined), "every house gets its street");
  // All of it hangs together.
  const seen = new Set([0]);
  const stack = [0];
  while (stack.length) for (const j of t.near[stack.pop()]) if (!seen.has(j)) seen.add(j), stack.push(j);
  check(seen.size === t.x.length, "one can walk from anywhere to anywhere");
  let long = 0;
  t.near.forEach((l, i) => l.forEach((j) => (long += j > i ? Math.hypot(t.x[i] - t.x[j], t.y[i] - t.y[j]) : 0)));
  near(long, t.length, 1e-6, "the length is kept count of");
  check(t.blocks() > 5, `blocks close: ${t.blocks()}`);
  // On a line of points the middle is passed by most: n(n−1)/2 pairs, k(n−1−k) of them through point k.
  const line = new Network(1);
  line.x = [0, 1, 2, 3, 4];
  line.y = [0, 0, 0, 0, 0];
  line.near = [[1], [0, 2], [1, 3], [2, 4], [3]];
  line.busy = [0, 0, 0, 0, 0];
  line.traffic(5);
  near(line.busy[2], 1, 1e-9, "the middle of a line is busiest");
  near(line.busy[1], 3 / 4, 1e-9, "and the next so much less");
  check(line.busy[0] === 0, "nobody passes the end");
}
// ---- A town
{
  const policy = { demand: 10, distance: 0.1, green: 1, limit: 0, quiet: 1 };
  const t = new Town(1, true);
  const water = t.use.reduce((s, u) => s + (u === WATER ? 1 : 0), 0);
  for (let y = 0; y < 90; y++) t.grow(policy);
  check(t.population > 1500 && t.work > 500, `it grows: ${t.population} people, ${t.work} jobs`);
  let far = 0;
  for (let i = 0; i < N * N; i++) {
    if ((t.use[i] === HOME || t.use[i] === WORK) && t.roadside(i) < 0) far++;
    check(t.floors[i] >= 0 && (t.floors[i] === 0 || t.use[i] === HOME || t.use[i] === WORK), "only buildings have floors");
  }
  check(far === 0, "every house stands by a road");
  check(t.use.reduce((s, u) => s + (u === WATER ? 1 : 0), 0) <= water, "the river stays, but for bridges");
  // All roads hang together.
  const start = t.use.indexOf(ROAD);
  const seen = new Set([start]);
  const stack = [start];
  while (stack.length) {
    const i = stack.pop();
    for (const d of [1, -1, N, -N]) {
      const j = i + d;
      if (j < 0 || j >= N * N || (d === 1 && i % N === N - 1) || (d === -1 && i % N === 0) || t.use[j] !== ROAD || seen.has(j)) continue;
      seen.add(j);
      stack.push(j);
    }
  }
  check(seen.size === t.use.reduce((s, u) => s + (u === ROAD ? 1 : 0), 0), "one net of roads");
  const low = new Town(1);
  for (let y = 0; y < 90; y++) low.grow({ ...policy, limit: 4 });
  check(Math.max(...low.floors) < 5.4, `building rules are kept: ${Math.max(...low.floors)}`);
}

console.log(`cities: ${failures} failures`);
if (failures > 0) process.exit(1);
