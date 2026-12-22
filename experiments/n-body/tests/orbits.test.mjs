// Integrators against the exact ellipse; planets against the sky; a star of gas
// against the theory of stars, and of what a black hole does to one.
import { eight, ellipse, energy, gravity, METHODS, truth } from "../integrators/methods.ts";
import { GM, kepler, onEllipse, solar } from "../planets/system.ts";
import { Star } from "../tidal/star.ts";
import { random } from "../shared/kit.ts";

let failures = 0;
const check = (ok, what) => {
  if (!ok) {
    failures++;
    console.log("FAIL:", what);
  }
};
const near = (a, b, tolerance, what) => check(Math.abs(a - b) <= tolerance, `${what}: ${a} against ${b}`);

// ---- Integrators
{
  const run = (method, steps, rounds, e = 0.3) => {
    const p = ellipse(e);
    const m = { x: Float64Array.from(p.x), v: Float64Array.from(p.v), t: 0, calls: 0 };
    const pull = gravity(p.mass);
    const e0 = energy(p.mass, m);
    let worst = 0;
    for (let i = 0; i < steps * rounds; i++) {
      method.step(m, pull, p.round / steps);
      worst = Math.max(worst, Math.abs(energy(p.mass, m) / e0 - 1));
    }
    const q = truth(e, m.t);
    return { off: Math.hypot(m.x[2] - m.x[0] - q[0], m.x[3] - m.x[1] - q[1]), worst, calls: m.calls };
  };
  const [x, y] = truth(0.4, 0);
  near(x, 1.4, 1e-12, "the ellipse begins at its furthest");
  near(y, 0, 1e-12, "on the axis");
  near(truth(0.4, Math.PI)[0], -0.6, 1e-12, "and is at its nearest half a round later");
  // Half the step: the error falls by 2 to the power of the method's order.
  for (const [i, order, steps] of [[0, 1, 20000], [2, 2, 200], [3, 4, 200], [4, 4, 400]]) {
    const [a, b] = [run(METHODS[i], steps, 1).off, run(METHODS[i], 2 * steps, 1).off];
    near(Math.log2(a / b), order, 0.35, `${METHODS[i].name} is of order ${order}`);
  }
  // Over a hundred times the time: leapfrog's energy is off by no more, Runge-Kutta's by a hundred times as much.
  const [leap, kutta] = [METHODS[2], METHODS[3]];
  check(run(leap, 200, 300).worst < 1.05 * run(leap, 200, 3).worst, "leapfrog's energy error does not grow");
  const grows = run(kutta, 50, 300).worst / run(kutta, 50, 3).worst;
  check(grows > 60, `Runge-Kutta's does (${grows.toFixed(0)} times in a hundred times the time)`);
  check(run(METHODS[5], 200, 300).worst > 5 * run(METHODS[5], 200, 3).worst, "and so does leapfrog's with a step that varies");
  check(run(METHODS[4], 100, 2).calls === 600, "looks at the pull are counted");
  // Three bodies come back to where they were.
  const p = eight();
  const m = { x: Float64Array.from(p.x), v: Float64Array.from(p.v), t: 0, calls: 0 };
  for (let i = 0; i < 2000; i++) METHODS[4].step(m, gravity(p.mass), p.round / 2000);
  p.x.forEach((v, i) => near(m.x[i], v, 1e-5, "the figure of eight closes"));
}
// ---- Planets
{
  // Along an ellipse exactly: in one step or in a hundred, and all the way round.
  const [x, v] = [new Float64Array(3), new Float64Array(3)];
  onEllipse(2.7, 0.6, 0.3, 1, 2, 0.5, GM, x, v, 0);
  const [y, w] = [x.slice(), v.slice()];
  const year = 2.7 ** 1.5;
  kepler(x, v, 0, GM, 0.37 * year);
  for (let i = 0; i < 100; i++) kepler(y, w, 0, GM, 0.0037 * year);
  x.forEach((q, i) => near(q, y[i], 1e-9, "one long glide or a hundred short ones"));
  const z = x.slice();
  kepler(x, v, 0, GM, year);
  x.forEach((q, i) => near(q, z[i], 1e-8, "a year brings it back"));
  // Someone who escapes.
  const [f, g] = [Float64Array.of(1, 0, 0), Float64Array.of(0, 1.5 * 2 * Math.PI, 0)];
  const e = 0.5 * g[1] ** 2 - GM;
  kepler(f, g, 0, GM, 0.5);
  near(0.5 * (g[0] ** 2 + g[1] ** 2 + g[2] ** 2) - GM / Math.hypot(...f), e, 1e-2 * Math.abs(e), "one that escapes keeps its energy");

  const s = solar(0);
  s.settle();
  near(s.shape(2).a, 1, 0.01, "the earth is as far from the sun as it is");
  near(s.shape(0).e, 0.2056, 0.001, "and Mercury as far from a circle");
  // The nearest Mars had been for 60,000 years: 0.3727, on 27 August 2003.
  let best = [9, 0];
  for (let i = 1; i < 365.25 * 5; i++) {
    s.step(1 / 365.25);
    const d = Math.hypot(s.x[6] - s.x[9], s.x[7] - s.x[10], s.x[8] - s.x[11]);
    if (d < best[0]) best = [d, 2000 + s.t];
  }
  near(best[0], 0.3727, 0.0005, "Mars came as near as it did");
  near(best[1], 2003.654, 0.01, "when it did");
  const error = (how) => {
    const q = solar(0);
    q.settle();
    const e0 = q.energy();
    let worst = 0;
    for (let i = 0; i < 2000; i++) {
      q[how](8 / 365.25);
      worst = Math.max(worst, Math.abs(q.energy() / e0 - 1));
    }
    return worst;
  };
  const [wh, leap] = [error("step"), error("leap")];
  check(wh < 3e-7 && leap > 50 * wh, `Wisdom and Holman's way is far better at the same step (${wh.toExponential(1)} against ${leap.toExponential(1)})`);
  // Jupiter clears what goes round three times while it does once.
  const belt = solar(240, 10, 4);
  const rand = random(3);
  const put = (a) => onEllipse(a + 0.02 * (rand() - 0.5), 0.05, 0.02, 6.28 * rand(), 6.28 * rand(), 6.28 * rand(), GM, belt.x, belt.v, 3 * belt.count++);
  for (let i = 0; i < 240; i++) put(i < 120 ? 5.2029 * 3 ** (-2 / 3) : 2.65);
  belt.settle();
  for (let i = 0; i < 30000; i++) belt.step(0.5);
  const wild = [0, 0];
  for (let i = 0; i < 240; i++) if (belt.shape(4 + i).e > 0.3) wild[i < 120 ? 0 : 1]++;
  check(wild[0] > 20 && wild[0] > 4 * wild[1], `at three to one asteroids are thrown off their circles, beside it not (${wild.join(" and ")} of 120)`);
}
// ---- A star
{
  const n = 400;
  const s = new Star(n, 1);
  while (s.t < 6) s.step(s.safe(), s.t < 4.8 ? 2.5 : 0);
  const radii = Array.from({ length: n }, (_, i) => Math.hypot(s.x[3 * i], s.x[3 * i + 1], s.x[3 * i + 2])).sort((a, b) => a - b);
  near(radii[n / 2], 0.54, 0.05, "half the star lies within 0.54 of its radius");
  near(Math.max(...s.rho), 1.43, 0.3, "and its middle is six times as dense as the mean");
  const keep = { x: s.x.slice(), v: s.v.slice(), h: s.h.slice(), rho: s.rho.slice() };
  const pass = (deep, until) => {
    const q = new Star(n, 1);
    for (const k of ["x", "v", "h", "rho"]) q[k].set(keep[k]);
    q.send(1000, deep);
    const e = Array.from({ length: n }, (_, i) => q.bound(i)).reduce((a, b) => a + b / n, 0);
    near(e, 0, 0.3, "it comes on a path that just escapes");
    let least = 99;
    while (q.t < until) {
      q.step(q.safe());
      const m = [0, 1, 2].map((c) => q.x.reduce((a, v, i) => a + (i % 3 === c ? v / n : 0), 0));
      least = Math.min(least, Math.hypot(...m));
    }
    near(least, 10 / deep, 1.2 / deep, "and as near as it was sent");
    return q;
  };
  const [graze, torn] = [pass(0.5, 15), pass(1, 20)];
  check(graze.core().share > 0.95, `grazing, it stays a star (${(100 * graze.core().share).toFixed(0)}%)`);
  check(torn.core().share < 0.15, `at 1 it does not (${(100 * torn.core().share).toFixed(0)}%)`);
  const back = Array.from({ length: n }, (_, i) => torn.bound(i)).filter((e) => e < 0).length / n;
  near(back, 0.5, 0.08, "half of it will come back");
}

console.log(`n-body, orbits: ${failures} failures`);
if (failures > 0) process.exit(1);
