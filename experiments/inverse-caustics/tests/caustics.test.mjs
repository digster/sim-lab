// Inverse Caustics: Snell's law is right, light is neither lost nor made,
// the Poisson solver solves, the descent's gradient is the loss's, and each
// solver's glass throws the picture it was asked for.
import { blur, bend, EDGE, ETA, heights, M, N, poisson, sculpt, shine, slopes, trace, WALL } from "../shared/optics.ts";
import { render, score } from "../shared/solver.ts";
import { demand, picture } from "../shared/target.ts";
import { Morph } from "../mesh-morph/solver.ts";
import { Transport } from "../optimal-transport/solver.ts";
import { Descent } from "../gradient-descent/solver.ts";

let failures = 0;
const check = (ok, what) => {
  if (!ok) {
    failures++;
    console.log("FAIL:", what);
  }
};
const near = (a, b, tolerance, what) => check(Math.abs(a - b) <= tolerance, `${what}: ${a} against ${b}`);

// Snell's law with angles: a face tilted by θ sends a straight ray off by asin(η sin θ) − θ.
for (const deg of [1, 10, 25, 38]) {
  const t = (deg * Math.PI) / 180;
  const s = Math.tan(t);
  near(Math.abs(bend(s * s) * s), Math.tan(Math.asin(ETA * Math.sin(t)) - t), 1e-12, `bending at ${deg}°`);
}
near(bend(Math.tan((43 * Math.PI) / 180) ** 2), 0, 0, "past 41.8° the light is trapped");

// Poisson: ∇² of the answer is the right-hand side (whose average is dropped).
{
  const u = new Float64Array(M * M);
  const r = new Float64Array(M * M);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) r[j * M + i] = Math.cos((3 * Math.PI * i) / N) * Math.cos((5 * Math.PI * j) / N) + 0.3 * Math.cos((Math.PI * i) / N);
  poisson(r, u);
  let worst = 0;
  for (let j = 1; j < N; j++) {
    for (let i = 1; i < N; i++) {
      const k = j * M + i;
      worst = Math.max(worst, Math.abs((u[k - 1] + u[k + 1] + u[k - M] + u[k + M] - 4 * u[k]) * N * N - r[k]));
    }
  }
  check(worst < 1e-9, `Poisson residual ${worst}`);
}

// Flat glass lights the table evenly; any gentle glass passes on all the light.
{
  const h = new Float64Array(M * M);
  const sx = new Float64Array(M * M);
  const sy = new Float64Array(M * M);
  const px = new Float64Array(M * M);
  const py = new Float64Array(M * M);
  const wall = new Float32Array(WALL * WALL);
  render(h, 1, 0, wall);
  for (const [i, j] of [[2, 2], [60, 3], [125, 125]]) near(wall[(j + EDGE) * WALL + i + EDGE], 1, 0.02, `flat glass at ${i}, ${j}`);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) h[j * M + i] = 0.02 * Math.cos((2 * Math.PI * i) / N) * Math.cos((Math.PI * j) / N);
  slopes(h, sx, sy);
  trace(h, sx, sy, 1, px, py);
  shine(px, py, wall);
  near(wall.reduce((a, b) => a + b, 0), N * N, 0.5, "light on the wall");
  blur(wall, 3);
  near(wall.reduce((a, b) => a + b, 0), N * N, 0.5, "light after the blur");
  // The other way: from where the light lands back to the glass.
  const back = new Float64Array(M * M);
  sculpt(px, py, 1, back);
  const mean = h.reduce((a, b) => a + b, 0) / h.length - back.reduce((a, b) => a + b, 0) / h.length;
  let worst = 0;
  for (let k = 0; k < h.length; k++) worst = Math.max(worst, Math.abs(h[k] - back[k] - mean));
  check(worst < 1.5e-4, `glass from its own light: off by ${worst}`);
  heights(sx, sy, back);
}

// The descent's gradient against finite differences, along smooth and rough directions.
{
  const d = new Descent(demand(picture("Cat"), 0.12), 1, 1);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) d.h[j * M + i] = 0.01 * Math.cos((Math.PI * i) / N) * Math.cos((2 * Math.PI * j) / N);
  const base = d.h.slice();
  const g = Float64Array.from(d.gradient());
  for (const [a, b] of [[1, 0], [2, 3], [7, 4], [12, 12]]) {
    const dir = base.map((_, k) => Math.cos((a * Math.PI * (k % M)) / N) * Math.cos((b * Math.PI * Math.floor(k / M)) / N));
    const e = 2e-6;
    d.h.set(base.map((v, k) => v + e * dir[k]));
    d.gradient();
    const up = d.loss;
    d.h.set(base.map((v, k) => v - e * dir[k]));
    d.gradient();
    const slope = (up - d.loss) / (2 * e);
    const said = g.reduce((s, v, k) => s + v * dir[k], 0);
    check(Math.abs(said - slope) < 0.02 * Math.abs(slope) + 1e-3, `gradient along (${a}, ${b}): ${said} against ${slope}`);
  }
}

// Each solver, asked for the spiral, throws it.
const g = demand(picture("Spiral"), 0.12);
const wall = new Float32Array(WALL * WALL);
for (const [name, solver, rounds] of [["mesh morph", new Morph(g, 1, 0.5), 40], ["optimal transport", new Transport(g, 1, 0.5), 45], ["gradient descent", new Descent(g, 1, 0.8), 130]]) {
  for (let i = 0; i < rounds; i++) solver.iterate();
  render(solver.h, 1, 0, wall);
  const { error, match } = score(wall, g);
  check(match > 0.99 && error < 0.06, `${name}: match ${match}, error ${error}`);
}

console.log(`inverse caustics: ${failures} failures`);
if (failures > 0) process.exit(1);
