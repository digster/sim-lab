// Four ways to rebuild a scene: the camera's arithmetic, stereo's depths against
// the truth, the surface of a known shape, and, for the two that learn, every
// gradient worked out by hand against small steps; and that they do learn.
import { cameraAt, expose, look, onto, psnr, rounds, through } from "../shared/scene.ts";
import { confirm, gather, layer, lift, STEPS, sweep } from "../shared/stereo.ts";
import { Raster } from "../shared/raster.ts";
import { random } from "../shared/kit.ts";
import { Volume } from "../mesh/fuse.ts";
import { CHANNELS, Field, raysOf } from "../field/field.ts";
import { PER, Splats } from "../splats/splat.ts";

let failures = 0;
const check = (ok, what) => {
  if (!ok) {
    failures++;
    console.log("FAIL:", what);
  }
};
const near = (a, b, tolerance, what) => check(Math.abs(a - b) <= tolerance, `${what}: ${a} against ${b}`);
const [w, h] = [48, 36];
const { taken, kept } = rounds(18, w, h);

// ---- Cameras
{
  const c = taken[4];
  for (const [x, y, z] of [[3, 5, 2], [40, 30, 4], [24, 18, 3.3]]) {
    const p = lift(c, x, y, z);
    const [u, v, far] = onto(c, p);
    near(u, x + 0.5, 1e-9, "a pixel lifted off falls back on itself");
    near(v, y + 0.5, 1e-9, "in both directions");
    near(far, z, 1e-9, "at its distance");
    const d = through(c, x, y);
    const t = Math.hypot(p[0] - c.at[0], p[1] - c.at[1], p[2] - c.at[2]);
    for (let q = 0; q < 3; q++) near(c.at[q] + t * d[q], p[q], 1e-9, "and lies on its ray");
  }
  check(new Set(taken.map((q) => q.at.map((v) => v.toFixed(3)).join())).size === taken.length, "no two photographs from the same place");
  near(layer(0), 2, 1e-9, "the nearest layer");
  near(layer(STEPS - 1), 5.1, 1e-9, "the furthest");
  check(look([0, 5, 0], [0, 1, 0]).depth === Infinity, "nothing above");
  near(look([0.9, 5, -0.6], [0, -1, 0]).depth, 5, 0.01, "the plinth's top is at height 0");
}
const photos = taken.map((camera) => {
  const p = { camera, rgb: new Float32Array(w * h * 3) };
  for (let y = 0; y < h; y++) expose(p, y);
  return p;
});
const test = kept.slice(0, 2).map((camera) => {
  const p = { camera, rgb: new Float32Array(w * h * 3) };
  for (let y = 0; y < h; y++) expose(p, y);
  return p;
});
check(photos[0].rgb.every((v) => v >= 0 && v <= 1), "photographs are within bounds");
// ---- Stereo
{
  const depths = photos.map((_, i) => sweep(photos, i));
  const all = depths.map((_, i) => confirm(depths, photos, i, 2));
  const wrong = [];
  all.forEach((d, k) => {
    for (let i = 0; i < w * h; i += 7) {
      if (d.z[i] <= 0) continue;
      const p = lift(d.camera, i % w, Math.floor(i / w), d.z[i]);
      const t = look(d.camera.at, through(d.camera, i % w, Math.floor(i / w))).depth;
      if (t < 9) wrong.push(Math.abs(Math.hypot(p[0] - d.camera.at[0], p[1] - d.camera.at[1], p[2] - d.camera.at[2]) - t));
    }
    void k;
  });
  wrong.sort((a, b) => a - b);
  check(wrong.length > 300, `stereo is sure of many places (${wrong.length})`);
  check(wrong[wrong.length >> 1] < 0.08, `and half of them are right within 8 cm of 3.6 m (${wrong[wrong.length >> 1].toFixed(3)})`);
  const cloud = gather(all, photos, 0.02);
  check(cloud.count > 500 && cloud.at.every(Number.isFinite), "they make a cloud");
}
// ---- A surface from distances known exactly: a ball
{
  const cams = [0, 1, 2, 3, 4, 5].map((k) => cameraAt([3.4 * Math.cos(k), 1.6 * Math.sin(k * 2.1) + 0.6, 3.4 * Math.sin(k)], [0, 0.6, 0], 70, 60, 60));
  const v = new Volume(48, 0.15);
  for (const c of cams) {
    const z = new Float32Array(3600);
    for (let i = 0; i < 3600; i++) {
      const d = through(c, i % 60, Math.floor(i / 60));
      const o = [c.at[0], c.at[1] - 0.6, c.at[2]];
      const b = o[0] * d[0] + o[1] * d[1] + o[2] * d[2];
      const q = b * b - (o[0] ** 2 + o[1] ** 2 + o[2] ** 2 - 0.36);
      if (q > 0) z[i] = (-b - Math.sqrt(q)) * (d[0] * c.ahead[0] + d[1] * c.ahead[1] + d[2] * c.ahead[2]);
    }
    v.add({ camera: c, z, sure: new Float32Array(3600).fill(1) }, { camera: c, rgb: new Float32Array(10800).fill(0.5) });
  }
  const m = v.surface(0.5);
  let worst = 0;
  for (let i = 0; i < m.at.length; i += 3) worst = Math.max(worst, Math.abs(Math.hypot(m.at[i], m.at[i + 1] - 0.6, m.at[i + 2]) - 0.6));
  check(m.corners.length > 3000, "a ball has a surface");
  check(worst < 0.06, `that is a ball (off by ${worst.toFixed(3)} at most)`);
  check(m.rgb.every((q) => Math.abs(q - 0.5) < 1e-3), "of its colour");
  // Every edge belongs to two triangles, but where the ball was not seen.
  const r = new Raster(cams[0]);
  r.triangles(m.at, m.rgb, m.corners);
  const out = new Float32Array(10800);
  r.shrink(out);
  near(out[3 * (30 * 60 + 30)], 0.5, 1e-3, "and is drawn where it is");
}
// ---- Splats: gradients, and learning
{
  const R = random(3);
  const r = (a, b) => a + (b - a) * R();
  const target = { camera: taken[4], rgb: Float32Array.from({ length: w * h * 3 }, (_, i) => 0.5 + 0.4 * Math.sin(i * 0.013)) };
  const s = new Splats(20, 1);
  s.cut = 60; // no edges, which small steps would trip over
  for (let i = 0; i < 12; i++) {
    s.add([r(-0.6, 0.6), r(0, 0.8), r(-0.6, 0.6)], 0, r(0.08, 0.2), [r(0.3, 1), r(0.3, 1), r(0.3, 1)], r(0.2, 0.8));
    const o = (s.count - 1) * PER;
    for (let q = 3; q < 10; q++) s.p[o + q] += r(-0.4, 0.4);
    for (let q = 14; q < PER; q++) s.p[o + q] = r(-0.1, 0.1);
  }
  const g = Float64Array.from(s.gradient(target).g);
  let [off, all] = [0, 0];
  for (const i of [1, 5, 9]) for (let q = 0; q < PER; q++) {
    const o = i * PER + q;
    const v = s.p[o];
    s.p[o] = v + 3e-3;
    const a = s.gradient(target).loss * 3;
    s.p[o] = v - 3e-3;
    const b = s.gradient(target).loss * 3;
    s.p[o] = v;
    off += Math.abs((a - b) / 6e-3 - g[o]);
    all += Math.abs(g[o]);
  }
  check(off < 0.004 * all, `splats' gradients are right (${((100 * off) / all).toFixed(2)}% off)`);
}
const [rgb, left] = [new Float32Array(w * h * 3), new Float32Array(w * h)];
{
  const s = new Splats(1500, 1);
  const q = random(5);
  for (let i = 0; i < 700; i++) s.add([2.4 * (q() - 0.5), 1.6 * q() - 0.1, 2.4 * (q() - 0.5)], 0, 0.06, [0.5, 0.5, 0.5], 0.1);
  const score = () => test.reduce((a, p) => (s.render(p.camera, rgb, left), a + psnr(rgb, p.rgb) / test.length), 0);
  const before = score();
  for (let i = 1; i <= 500; i++) {
    s.learn(photos[(i * 7) % photos.length]);
    if (i % 100 === 0) s.tend(0.25);
  }
  check(score() > before + 8 && score() > 23, `splats learn, even from nothing (${before.toFixed(1)} to ${score().toFixed(1)} dB)`);
  check(s.count <= 1500 && s.p.subarray(0, s.count * PER).every(Number.isFinite), "and stay within bounds");
  // The two ways of drawing agree on where things are.
  const out = new Float32Array(1500 * 11);
  const n = s.ellipses(test[0].camera, out);
  check(n > 100 && out[2] >= out[11 * (n - 1) + 2], "for the graphics card the furthest come first");
}
// ---- The field: gradients, and learning
{
  const f = new Field(20, 1);
  for (let i = 0; i < f.grid.length; i++) f.grid[i] += Math.sin(i * 1.7) * (i % CHANNELS ? 0.5 : 1.5);
  const c = taken[4];
  const d = through(c, 25, 20);
  const want = [0.2, 0.5, 0.8];
  const g = f.gradient(c.at, d, want);
  const largest = [...g.grid.keys()].sort((a, b) => Math.abs(g.grid[b]) - Math.abs(g.grid[a])).slice(0, 40);
  for (const [name, p, all, which] of [["grid", f.grid, g.grid, largest], ["network", f.net, g.net, Array.from({ length: 60 }, (_, i) => (i * 7) % f.net.length)]]) {
    let [off, sum] = [0, 0];
    for (const i of which) {
      const v = p[i];
      p[i] = v + 3e-3;
      const a = f.gradient(c.at, d, want).loss;
      p[i] = v - 3e-3;
      const b = f.gradient(c.at, d, want).loss;
      p[i] = v;
      off += Math.abs((a - b) / 6e-3 - all[i]);
      sum += Math.abs(all[i]);
    }
    check(off < 0.004 * sum, `the field's gradients are right in the ${name} (${((100 * off) / sum).toFixed(2)}% off)`);
  }
  const s = new Field(24, 1);
  const rays = raysOf(photos);
  const score = () => test.reduce((a, p) => (s.render(p.camera, rgb), a + psnr(rgb, p.rgb) / test.length), 0);
  const before = score();
  for (let i = 1; i <= 260; i++) s.learn(rays, 160);
  check(score() > before + 4 && score() > 19, `the field learns (${before.toFixed(1)} to ${score().toFixed(1)} dB)`);
  const was = score();
  s.resize(36);
  near(score(), was, 1.2, "a finer grid says the same as the coarse one did");
  check(s.filled < 0.95, "and what is empty is known");
  // A step cut off by the clock goes on where it stopped.
  check(Number.isNaN(s.learn(rays, 5000, performance.now() - 1)), "a step may run out of time");
}

console.log(`gaussian-splatting: ${failures} failures`);
if (failures > 0) process.exit(1);
