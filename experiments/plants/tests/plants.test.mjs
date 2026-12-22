// Plants: strings that grow as Lindenmayer's algae did, crowns that are
// filled, sap that is all shared out, and a wood that thins and changes as
// woods do.
import { Stand, answer, height, SPECIES } from "../forest/stand.ts";
import { begin, KINDS, rewrite, rules, walk } from "../l-systems/grammar.ts";
import { Garden, HABITS } from "../light/trees.ts";
import { random } from "../shared/kit.ts";
import { Colony, inside } from "../space-colonisation/colonise.ts";

let failures = 0;
const check = (ok, what) => {
  if (!ok) {
    failures++;
    console.log("FAIL:", what);
  }
};
const near = (a, b, tolerance, what) => check(Math.abs(a - b) <= tolerance, `${what}: ${a} against ${b}`);

// ---- Strings
{
  // Lindenmayer's algae: A -> AB, B -> A. The lengths are Fibonacci's numbers.
  const r = rules("A -> AB", "B -> A");
  let w = begin("A");
  const lengths = [];
  for (let i = 1; i <= 8; i++) {
    w = rewrite(w, r, i, random(1));
    lengths.push(w.text.length);
  }
  check(lengths.join() === "2,3,5,8,13,21,34,55", `algae: ${lengths}`);
  const plain = { angle: 90, roll: 90, shorter: 0.5, thinner: 0.5, thick: 0.1, droop: 0, uneven: 0 };
  // Four times forward and a quarter turn: back where it began.
  const square = walk(begin("F+F+F+F"), plain, 0);
  near(Math.hypot(square.wood[27], square.wood[28], square.wood[29]), 0, 1e-12, "a square closes");
  const branch = walk(begin("F[+F]F"), plain, 0);
  near(branch.wood[20], 2, 1e-12, "after a bracket it goes on from where it was");
  near(walk(begin('F"F'), plain, 0).wood[12], 1.5, 1e-12, 'a " makes lengths shorter');
  const odds = rules("F -> 0.25: X | Y");
  let x = 0;
  const rand = random(5);
  for (let i = 0; i < 2000; i++) if (rewrite(begin("F"), odds, 1, rand).text === "X") x++;
  near(x / 2000, 0.25, 0.03, "chances are kept to");
  for (const [name, k] of Object.entries(KINDS)) {
    let v = begin(k.axiom);
    const q = random(2);
    for (let i = 1; i <= Math.min(k.rounds, 5); i++) v = rewrite(v, k.rules, i, q);
    let depth = 0;
    let low = 0;
    for (const c of v.text) {
      depth += c === "[" ? 1 : c === "]" ? -1 : 0;
      low = Math.min(low, depth);
    }
    check(depth === 0 && low === 0, `${name}: brackets match`);
    check(walk(v, k, 5).wood.every(Number.isFinite), `${name} can be walked`);
  }
  // Hilbert's curve goes through every cell of a cube once.
  let h = begin(KINDS["Hilbert's curve"].axiom);
  for (let i = 1; i <= 2; i++) h = rewrite(h, KINDS["Hilbert's curve"].rules, i, random(1));
  const path = walk(h, KINDS["Hilbert's curve"], 2).wood;
  const seen = new Set(["0,0,0"]);
  for (let i = 0; i < path.length; i += 8) seen.add([path[i + 3], path[i + 4], path[i + 5]].map((v) => Math.round(v)).join());
  check(path.length / 8 === 63 && seen.size === 64, `Hilbert: ${path.length / 8} steps, ${seen.size} places`);
}
// ---- Filling a space
{
  const space = { shape: "Round", points: 600, step: 0.06, kill: 0.15, sight: 0.6, droop: 0, trunk: 1 };
  const c = new Colony(space, 1);
  const first = c.points.slice();
  while (!c.done && c.round < 300) c.grow();
  check(c.points.length === 0, "every point is reached");
  let far = 0;
  for (let k = 0; k < first.length; k += 3) far = Math.max(far, c.nearest(first[k], first[k + 1], first[k + 2])[1]);
  check(far <= space.kill, `and has wood near it: ${far}`);
  let out = 0;
  for (let i = 0; i < c.x.length; i++) {
    if (c.y[i] > 1.2 && !inside("Round", 1, c.x[i] * 0.85, 2 + (c.y[i] - 2) * 0.85, c.z[i] * 0.85)) out++;
    check(c.parent[i] < i, "children come after their parents");
  }
  check(out < c.x.length * 0.01, "the crown keeps its shape");
  // Leonardo's rule: with power 2 the cross-sections of all twigs add up to the trunk's.
  const r = c.thickness(0.01, 2);
  near(r[0] ** 2, c.children.filter((n) => n === 0).length * 0.0001, 1e-9, "Leonardo's rule");
  for (const shape of ["Umbrella", "Two crowns"]) {
    const d = new Colony({ ...space, shape }, 1);
    while (!d.done && d.round < 300) d.grow();
    check(d.points.length < 600 * 3 * 0.05, `${shape} is filled`);
  }
}
// ---- Light and sap
{
  const alone = new Garden([[0, 0]], HABITS["Spreading, like an oak"], 1);
  for (let y = 0; y < 14; y++) alone.grow();
  check(alone.living() > 120, `an oak grows: ${alone.living()}`);
  // Sap is neither made nor lost at a fork.
  let worst = 0;
  alone.nodes.forEach((n) => {
    if (n.gone || n.on < 0 || n.side < 0 || alone.nodes[n.on].year === alone.year || alone.nodes[n.side].year === alone.year) return;
    worst = Math.max(worst, Math.abs(alone.nodes[n.on].v + alone.nodes[n.side].v - n.v));
  });
  near(worst, 0, 1e-9, "sap is all shared out");
  check(alone.light(0, alone.height() * 0.55, 0) < 0.6, "it is dark inside a crown");
  check(alone.light(2.5, 3, 2.5) > 0.95, "and light beside it");
  // Two trees close together lean apart.
  const pair = new Garden([[-0.4, 0], [0.4, 0]], HABITS["Spreading, like an oak"], 3);
  for (let y = 0; y < 20; y++) pair.grow();
  const mean = [0, 1].map((t) => {
    const own = pair.nodes.filter((n) => !n.gone && n.tree === t && n.y > 0.8);
    return own.reduce((s, n) => s + n.x, 0) / own.length;
  });
  check(mean[1] - mean[0] > 1, `neighbours grow away from each other: ${mean[1] - mean[0]}`);
  const wall = new Garden([[0, 0]], HABITS["Spreading, like an oak"], 3);
  wall.walls.push({ x0: -0.8, x1: -0.55, y1: 3, z0: -2, z1: 2 });
  for (let y = 0; y < 14; y++) wall.grow();
  check(wall.nodes.every((n) => !(n.x > -0.8 && n.x < -0.55 && n.y < 3 && Math.abs(n.z) < 2)), "nothing grows into a wall");
  const before = alone.living();
  const limb = alone.nodes.findIndex((n) => !n.gone && n.size > 10 && n.parent > 3);
  alone.saw(limb);
  check(alone.living() < before - 5, "sawing takes a limb off");
  for (let y = 0; y < 3; y++) alone.grow();
  check(alone.living() > 0 && alone.nodes.every((n) => Number.isFinite(n.x)), "and it goes on growing");
}
// ---- A wood
{
  near(answer(true, 1), 1, 0.02, "full light, full growth (shade's friend)");
  near(answer(false, 1), 1, 0.02, "and the sun's");
  check(answer(true, 0.15) > 2.5 * answer(false, 0.15), "in deep shade beech grows where birch cannot");
  const s = new Stand(1);
  for (let y = 0; y < 60; y++) s.grow();
  const young = SPECIES.map((_, k) => s.basal(k));
  for (let y = 60; y < 280; y++) s.grow();
  const old = SPECIES.map((_, k) => s.basal(k));
  check(young[0] > young[2], `birch comes first: ${young}`);
  check(old[2] > 2 * old[0] && old[2] > old[1], `beech last: ${old}`);
  check(old[0] + old[1] + old[2] < 95, "no wood can hold more than so much");
  const n = s.trees.length;
  const cut = s.fell(32, 32, 10);
  check(cut > 5 && s.trees.length === n - cut && s.trees.every((t) => Math.hypot(t.x - 32, t.z - 32) > 10), "a gap is a gap");
  const p = new Stand(2);
  p.plant(1, 1600, true);
  p.seeding = false;
  const points = [];
  for (let y = 0; y < 110; y++) {
    p.grow();
    if (y > 25) points.push([Math.log(p.crowd().stems), Math.log(p.crowd().mass)]);
  }
  const m = [0, 1].map((i) => points.reduce((a, b) => a + b[i], 0) / points.length);
  const slope = points.reduce((a, b) => a + (b[0] - m[0]) * (b[1] - m[1]), 0) / points.reduce((a, b) => a + (b[0] - m[0]) ** 2, 0);
  near(slope, -1.5, 0.35, "a plantation thins by Yoda's law");
  check(Math.max(...p.trees.map(height)) < SPECIES[1].tall, "no pine is taller than pines get");
}

console.log(`plants: ${failures} failures`);
if (failures > 0) process.exit(1);
