// Ecosystem: the equations against what is known of them, and a world of
// animals whose books must balance.
import { balance, change, hump, kept, steady, step } from "../equations/food.ts";
import { apart, RANGE, TRAITS, World } from "../evolution/world.ts";

let failures = 0;
const check = (ok, what) => {
  if (!ok) {
    failures++;
    console.log("FAIL:", what);
  }
};
const near = (a, b, tolerance, what) => check(Math.abs(a - b) <= tolerance, `${what}: ${a} against ${b}`);

// ---- Equations
{
  const lv = { model: "Lotka-Volterra", rich: 1, greed: 1.5, full: 0, death: 0.5 };
  let s = [1, 0.3, 0];
  const before = kept(lv, s);
  for (let i = 0; i < 20000; i++) s = step(lv, s, 0.02);
  near(kept(lv, s), before, 1e-5, "Lotka and Volterra's circles keep their number");
  const rm = { model: "Rosenzweig-MacArthur", rich: 1, greed: 5, full: 3, death: 0.6 };
  for (const rich of [0.35, 0.5, 0.7, 0.8, 1, 1.5]) {
    const f = { ...rm, rich };
    const b = balance(f);
    const [dx, dy] = change(f, [b.x, b.y, 0]);
    near(Math.hypot(dx, dy), 0, 1e-12, "nothing changes at the balance");
    let q = [b.x * 1.05, b.y, 0];
    for (let i = 0; i < 100000; i++) q = step(f, q, 0.02);
    let far = 0;
    for (let i = 0; i < 3000; i++) {
      q = step(f, q, 0.02);
      far = Math.max(far, Math.hypot(q[0] - b.x, q[1] - b.y));
    }
    check(steady(f) === far < 0.01, `richness ${rich}: the hump says ${steady(f) ? "steady" : "round"} (top at ${hump(f)}, balance at ${b.x}), it strays ${far}`);
  }
  check(balance({ ...rm, rich: 0.1 }) === null, "too poor a pasture keeps no predators");
  // Hastings and Powell's chaos: a hair's breadth grows, and nothing leaves the bowl.
  const hp = { model: "Three levels", rich: 1, greed: 5, full: 3, death: 0.4 };
  let a = [0.7, 0.2, 8];
  let b = [0.7001, 0.2, 8];
  let most = 0;
  for (let i = 0; i < 150000; i++) {
    a = step(hp, a, 0.02);
    b = step(hp, b, 0.02);
    if (i > 100000) most = Math.max(most, Math.abs(a[2] - b[2]));
  }
  check(most > 0.5 && a[2] > 7 && a[2] < 11, `twins part: ${most}`);
}
// ---- The world
{
  const climate = { growth: 0.006, patchy: 0.5, mutation: 0.06, seasons: 0, use: 0.6, wanderers: false };
  const w = new World(climate, 2);
  let [g, h] = [w.grazers.count, w.hunters.count];
  for (let i = 0; i < 4000; i++) w.step();
  // Every animal is accounted for: born, less starved, eaten and old.
  check(g + h + w.born - w.starved - w.eaten - w.aged === w.grazers.count + w.hunters.count, "the register adds up");
  check(w.grazers.count > 100 && w.grazers.count < w.grazers.most, `grazers live: ${w.grazers.count}`);
  check(w.plants.every((v) => v >= 0 && v < 2.2), "plants stay between nothing and full");
  for (const herd of [w.grazers, w.hunters]) {
    for (let i = 0; i < herd.count; i++) {
      check(herd.energy[i] > 0 && Number.isFinite(herd.x[i] + herd.y[i]), "the living have energy and a place");
      for (const t of TRAITS) check(herd.gene[t][i] >= RANGE[t][0] - 1e-6 && herd.gene[t][i] <= RANGE[t][1] + 1e-6, `${t} in range`);
    }
  }
  near(apart(1, 150, 152), -3, 1e-9, "the short way is over the edge");
  // Without mutation nobody evolves: every trait is one its forebears had.
  const same = new World({ ...climate, mutation: 0 }, 3);
  const had = new Set(same.grazers.gene.speed.subarray(0, same.grazers.count));
  for (let i = 0; i < 1500; i++) same.step();
  check(same.grazers.gene.speed.subarray(0, same.grazers.count).every((v) => had.has(v)), "no mutation, no new traits");
  // The same world number is the same world.
  const [a, b] = [new World(climate, 7), new World(climate, 7)];
  for (let i = 0; i < 500; i++) {
    a.step();
    b.step();
  }
  check(a.grazers.count === b.grazers.count && a.grazers.x[5] === b.grazers.x[5], "worlds repeat");
  // Hunters with nothing to hunt starve.
  const bare = new World({ ...climate, growth: 0 }, 1);
  bare.grazers.count = 0;
  for (let i = 0; i < 4000; i++) bare.step();
  check(bare.hunters.count === 0, "no prey, no hunters");
}

console.log(`ecosystem: ${failures} failures`);
if (failures > 0) process.exit(1);
