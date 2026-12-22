// Ant colonies: trails that feed a nest, a bridge whose odds match its rule,
// jobs that get done whoever is taken away, and trips that are trips.
import { Bridge, choose } from "../double-bridge/bridge.ts";
import { Ants, nearest, Towns, untangle } from "../colony-optimisation/aco.ts";
import { Nest } from "../labour/nest.ts";
import { random } from "../shared/kit.ts";
import { Colony, GROUNDS, H, W } from "../trails/colony.ts";

let failures = 0;
const check = (ok, what) => {
  if (!ok) {
    failures++;
    console.log("FAIL:", what);
  }
};
const near = (a, b, tolerance, what) => check(Math.abs(a - b) <= tolerance, `${what}: ${a} against ${b}`);

// ---- Trails
{
  const habits = { dry: 300, fades: 0.02, spreads: 0.02, strict: 5, wander: 0.12, home: "scent" };
  const c = new Colony(600, habits, 1);
  GROUNDS["Open field"](c);
  const start = c.left();
  for (let i = 0; i < 2500; i++) c.step();
  const carried = c.carrying.reduce((a, b) => a + b, 0);
  // Crumbs are neither made nor lost, but for those that lost ants had with them.
  check(start - c.left() - c.brought - carried >= 0 && start - c.left() - c.brought - carried <= c.lost, "every crumb is accounted for");
  check(c.brought > 100, `food comes home by scent: ${c.brought}`);
  for (let i = 0; i < c.count; i++) check(!c.shut(c.x[i], c.y[i]), "no ant is in a wall");
  // A trail grows stronger towards what it leads to.
  let [close, far] = [0, 0];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const d = Math.hypot(x - 128, y - 75);
      if (d < 12) close = Math.max(close, c.toHome[y * W + x]);
      if (d > 60 && d < 62) far = Math.max(far, c.toHome[y * W + x]);
    }
  }
  check(close > far, "the way home smells most at home");
  const steps = new Colony(600, { ...habits, home: "steps" }, 1);
  GROUNDS["Open field"](steps);
  for (let i = 0; i < 2500; i++) steps.step();
  check(steps.brought > c.brought && steps.trip < c.trip, "counting steps gets home quicker in the open");
  const wall = new Colony(300, habits, 2);
  GROUNDS.Maze(wall);
  for (let i = 0; i < 600; i++) wall.step();
  for (let i = 0; i < W * H; i++) if (wall.wall[i]) check(wall.toHome[i] === 0 && wall.toFood[i] === 0, "no scent in walls");
}
// ---- The bridge
{
  const setup = { ratio: 2, short: 20, rate: 0.5, k: 20, n: 2, fades: 0, opens: 0 };
  near(choose(0, 0, setup), 0.5, 1e-12, "no marks, no preference");
  near(choose(30, 5, setup), 2500 / (2500 + 625), 1e-12, "the measured rule");
  const settle = (over, runs = 150) => {
    let [short, long] = [0, 0];
    for (let i = 0; i < runs; i++) {
      const b = new Bridge({ ...setup, ...over }, i + 1);
      for (let t = 0; t < 3600; t += 0.25) b.step(0.25);
      if (b.share > 0.8) short++;
      if (b.share < 0.2) long++;
    }
    return [short / runs, long / runs];
  };
  const [s, l] = settle({});
  check(s > 2 * l && s > 0.55, `twice as long: ${s} settle on the short, ${l} on the long`);
  const [a, b] = settle({ ratio: 1 });
  near(a, b, 0.15, "two the same: either, equally often");
  check(a + b > 0.85, "but nearly always one of them");
  check(settle({ n: 1 }, 60)[0] < 0.1, "drawn in proportion they never settle");
  check(settle({ opens: 1200 }, 60)[1] > 0.95, "a short way opened late is not taken");
}
// ---- Labour
{
  const rules = { needs: [1.5, 1, 2], tires: 0.1, unlike: 0.4, learns: 0.3 };
  const run = (nest, seconds) => {
    for (let t = 0; t < seconds; t += 0.25) nest.step(0.25);
  };
  const nest = new Nest(120, rules, 1);
  run(nest, 1800);
  const mean = [0, 0, 0];
  for (let k = 0; k < 600; k++) {
    nest.step(0.25);
    nest.at.forEach((v, j) => (mean[j] += v / 600));
  }
  // At rest as many work as the job needs: needs × 10 of a hundred ants.
  rules.needs.forEach((n, j) => near(mean[j], n * 12, n * 12 * 0.15, "as many as are needed"));
  const removed = nest.remove(0);
  check(removed > 15, "there are nurses to take away");
  run(nest, 1200);
  check(nest.cry[0] < 40 && nest.at[0] > 8, `others take over the brood: ${nest.at[0]} at it`);
  nest.restore();
  check(nest.living() === 120, "and they can come back");
  const same = new Nest(120, { ...rules, unlike: 0, learns: 0 }, 2);
  run(same, 1800);
  check(nest.division() > 2 * same.division(), "learning divides the labour");
}
// ---- Trips
{
  const rand = random(3);
  const n = 40;
  const t = new Towns(Array.from({ length: n }, rand), Array.from({ length: n }, rand));
  const whole = (trip) => trip.length === n && new Set(trip).size === n;
  const first = nearest(t);
  const plain = t.length(first);
  const better = untangle(t, first.slice());
  check(whole(first) && whole(better) && t.length(better) <= plain, "untangling keeps every town and never lengthens");
  const ants = new Ants(t, { ants: 15, scent: 1, nearness: 2.5, fades: 0.05, untangle: false }, 1);
  let was = ants.length;
  for (let i = 0; i < 200; i++) {
    ants.go();
    check(whole(ants.latest) && ants.length <= was + 1e-12, "each trip visits all, and the best only gets better");
    was = ants.length;
  }
  check(ants.length < plain * 0.95, `ants beat the nearest-town way: ${ants.length} against ${plain}`);
  for (let i = 0; i < n * n; i++) check(ants.scent[i] >= ants.low() * 0.999 && ants.scent[i] <= ants.top() * 1.001, "scent keeps between its limits");
  // Towns on a circle: the way round is the shortest, and is found.
  const ring = new Towns(Array.from({ length: 24 }, (_, i) => Math.cos((i * 7 * Math.PI) / 12)), Array.from({ length: 24 }, (_, i) => Math.sin((i * 7 * Math.PI) / 12)));
  const round = new Ants(ring, { ants: 15, scent: 1, nearness: 2, fades: 0.1, untangle: false }, 1);
  for (let i = 0; i < 100; i++) round.go();
  near(round.length, 48 * Math.sin(Math.PI / 24), 1e-9, "round a ring");
}

console.log(`ants: ${failures} failures`);
if (failures > 0) process.exit(1);
