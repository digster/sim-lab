// Evolving Creatures: the physics gives nothing away for free, trials repeat
// exactly, CMA-ES solves problems with known answers, and each way of
// evolving gets somewhere.
import { Body, ground, STEP, TASKS, trial } from "../shared/body.ts";
import { hatch, MOST_JOINTS, mutate, PLANS } from "../shared/genes.ts";
import { random } from "../shared/kit.ts";
import { Genetic } from "../genetic-algorithm/evolver.ts";
import { Adaptation, CMA, eigen } from "../cma-es/evolver.ts";
import { ACROSS, Elites, UP } from "../map-elites/evolver.ts";

let failures = 0;
const check = (ok, what) => {
  if (!ok) {
    failures++;
    console.log("FAIL:", what);
  }
};

// A body whose muscles never move falls, settles and stays: no hop, no walk.
const rand = random(5);
for (let k = 0; k < 40; k++) {
  const g = hatch(rand);
  for (const l of g.links) if (l.swing > 0) l.swing = 1e-9;
  const b = new Body(g, "Jump");
  for (let i = 0; i < 6 / STEP; i++) b.step();
  const [x] = b.middle();
  for (let i = 0; i < 6 / STEP; i++) b.step();
  check(b.highest < 0.06, `a dead body hopped ${b.highest} m`);
  check(Math.abs(b.middle()[0] - x) < 0.02, `a dead body crept ${b.middle()[0] - x} m`);
}
// In water nothing pushes but the creature: without drag its middle could not move, and drag alone brings it to rest.
{
  const g = hatch(rand);
  for (const l of g.links) if (l.swing > 0) l.swing = 1e-9;
  const b = new Body(g, "Swim");
  b.v.fill(1);
  const speed = () => Math.max(...b.v.map(Math.abs));
  let last = speed();
  for (let i = 0; i < 400; i++) b.step();
  check(speed() < 0.6 * last, "water should slow a drifting body");
  last = speed();
  check(last >= 0, "still finite");
}
// Bones keep their length even in a violent creature.
{
  const g = PLANS["Two legs"];
  const wild = { ...g, beat: 2.2, links: g.links.map((l, i) => ({ ...l, swing: l.swing && 0.4, phase: i / 7 })) };
  const b = new Body(wild, "Walk");
  let worst = 0;
  for (let i = 0; i < 1200; i++) {
    b.step();
    for (const l of wild.links) {
      if (l.swing) continue;
      const rest = Math.hypot(g.joints[l.a].x - g.joints[l.b].x, g.joints[l.a].y - g.joints[l.b].y);
      worst = Math.max(worst, Math.abs(Math.hypot(b.x[l.a * 2] - b.x[l.b * 2], b.x[l.a * 2 + 1] - b.x[l.b * 2 + 1]) / rest - 1));
    }
  }
  check(worst < 0.08, `a bone stretched by ${(worst * 100).toFixed(1)}%`);
}
// The same genome scores the same, twice.
for (const task of TASKS) {
  const g = hatch(random(9));
  check(trial(g, task).score === trial(g, task).score, `${task}: a trial should repeat exactly`);
}
check(ground("Climb", 0) === 0 && ground("Climb", 5) > ground("Climb", 3) && ground("Walk", 50) === 0, "the ground");

// Children are always sound bodies: links between joints that exist, a muscle at least, sizes within reason.
{
  let g = hatch(rand);
  for (let i = 0; i < 3000; i++) {
    g = mutate(g, rand, 2, true);
    const sound = g.joints.length >= 3 && g.joints.length <= MOST_JOINTS && g.links.length === 2 * g.joints.length - 3 && g.links.every((l) => l.a !== l.b && l.a < g.joints.length && l.b < g.joints.length) && g.links.some((l) => l.swing > 0);
    if (!sound) {
      check(false, `mutation ${i} made an unsound body: ${JSON.stringify(g)}`);
      break;
    }
  }
}

// Eigenvectors rebuild the matrix.
{
  const A = [[4, 1, 0.5, 0], [1, 3, -0.7, 0.2], [0.5, -0.7, 2, 0.4], [0, 0.2, 0.4, 1]];
  const { values, vectors } = eigen(A);
  let worst = 0;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) worst = Math.max(worst, Math.abs(values.reduce((s, v, k) => s + v * vectors[i][k] * vectors[j][k], 0) - A[i][j]));
  check(worst < 1e-10, `eigen: off by ${worst}`);
}
// CMA-ES on Hansen's test functions: a stretched bowl and Rosenbrock's curved valley.
for (const [name, f, evaluations] of [
  ["an ellipsoid stretched a thousandfold", (x) => x.reduce((s, v, i) => s + 1000 ** (i / (x.length - 1)) * v * v, 0), 6000],
  ["Rosenbrock's valley", (x) => x.slice(1).reduce((s, v, i) => s + 100 * (v - x[i] ** 2) ** 2 + (1 - x[i]) ** 2, 0), 8000],
]) {
  const c = new CMA(new Array(8).fill(0.5), 0.5, random(3));
  for (let i = 0; i < evaluations / c.lambda; i++) c.tell(Array.from({ length: c.lambda }, () => c.ask()).sort((a, b) => f(a) - f(b)));
  check(f(c.m) < 1e-8, `CMA-ES on ${name}: ${f(c.m)}`);
}

// Each way of evolving improves, and keeps its best.
for (const [name, e, trials, want] of [
  ["genetic algorithm", new Genetic("Walk", { seed: 1, population: 60, mutation: 1 }), 1200, 6],
  ["CMA-ES", new Adaptation("Walk", { seed: 1, plan: "Four legs", sigma: 0.6, lambda: 0 }), 600, 6],
  ["MAP-Elites", new Elites("Walk", { seed: 1, start: 200, mutation: 1 }), 1500, 6],
]) {
  let last = -Infinity;
  for (let i = 0; i < trials; i++) {
    e.work();
    if (e.bestScore < last) check(false, `${name} lost its best`);
    last = e.bestScore;
  }
  check(e.bestScore > want, `${name}: walked ${e.bestScore.toFixed(1)} m after ${trials} trials`);
  check(Math.abs(trial(e.best, "Walk").score - e.bestScore) < 1e-12, `${name}: its best does not repeat its score`);
  if (e instanceof Elites) check(e.filled > 25 && e.boxes.length === ACROSS * UP, `MAP-Elites filled only ${e.filled} boxes`);
}

console.log(`evolving creatures: ${failures} failures`);
if (failures > 0) process.exit(1);
