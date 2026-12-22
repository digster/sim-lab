// The GPU ocean's parts that run on the CPU: the spectrum has the height the
// formula promises, the transform is right, waves move at the speed they
// should, and things float at the depth Archimedes gives them.
import { amplitudes, G, jonswap, significant, SIZE, Swell, TILES, transform, wave } from "../gpu-ocean/spectrum.ts";
import { Float, SHAPES } from "../gpu-ocean/floats.ts";

let failures = 0;
const check = (ok, what) => {
  if (!ok) {
    failures++;
    console.log("FAIL:", what);
  }
};
const near = (a, b, tolerance, what) => check(Math.abs(a - b) <= tolerance, `${what}: ${a} against ${b}`);

const sea = { wind: 14, heading: 0.4, fetch: 150000, seed: 1 };
// The spectrum's area in closed form: α g² / (5 ω_p⁴), times 1 / (1 − 0.287 ln 3.3) for the sharper peak (Goda).
{
  const alpha = 0.076 * (sea.wind ** 2 / (sea.fetch * G)) ** 0.22;
  const peak = 22 * (G ** 2 / (sea.wind * sea.fetch)) ** (1 / 3);
  near(significant(sea), 4 * Math.sqrt((alpha * G ** 2) / (5 * peak ** 4) / (1 - 0.287 * Math.log(3.3))), 0.06, "significant wave height");
}
check(jonswap(0.2, sea) < jonswap(0.7, sea), "no energy far below the peak");

// The transform against the sum it stands for.
{
  const n = 8;
  const re = Float64Array.from({ length: 64 }, (_, i) => Math.sin(i * 1.7));
  const im = Float64Array.from({ length: 64 }, (_, i) => Math.cos(i * 0.6));
  const a = re.slice();
  const b = im.slice();
  transform(a, b, n);
  for (const [x, y] of [[0, 0], [3, 5], [7, 1]]) {
    let r = 0;
    let s = 0;
    for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) {
      const p = (2 * Math.PI * (u * x + v * y)) / n;
      r += re[v * n + u] * Math.cos(p) - im[v * n + u] * Math.sin(p);
      s += re[v * n + u] * Math.sin(p) + im[v * n + u] * Math.cos(p);
    }
    near(a[y * n + x], r, 1e-10, "transform, real part");
    near(b[y * n + x], s, 1e-10, "transform, imaginary part");
  }
}

// The random sea holds the variance the spectrum gives it, within the scatter of one draw.
let ratio = 0;
for (let seed = 1; seed <= 6; seed++) {
  const h0 = amplitudes(0, { ...sea, seed });
  const s = new Swell(h0, 64);
  s.update(3, 1);
  ratio += (4 * Math.sqrt(s.variance())) / significant(sea) / 6;
}
near(ratio, 1, 0.12, "height of the simulated sea over the formula's");

// One wave alone: a sine that travels at ω/k along its direction, and whose crests pinch.
{
  const h0 = new Float32Array(SIZE * SIZE * 2);
  h0[3 * 2] = 0.5; // three waves along x in the tile
  const s = new Swell(h0, 64);
  const k = (3 * 2 * Math.PI) / TILES[0];
  const w = Math.sqrt(G * k);
  for (const t of [0, 2.5]) {
    s.update(t, 0);
    // The wave h₀ e^{i(kx + ωt)} plus its mirror: 2 × 0.5 cos(kx + ωt).
    for (const x of [0, 10, 33]) near(s.height(x, 7), Math.cos(k * x + w * t), 0.02, `one wave at ${x} m, ${t} s`);
  }
  // With the pinch on, crests are sharper than troughs: less of the surface stands above the middle.
  s.update(0, 1);
  let high = 0;
  for (let x = 0; x < TILES[0]; x++) if (s.height(x, 0) > 0) high++;
  check(high / TILES[0] < 0.49, `share of the surface above the middle: ${high / TILES[0]}`);
  const [r, i] = wave(h0, 3, 0, 1, (2 * Math.PI) / TILES[0]);
  near(Math.hypot(r, i), 0.5, 1e-6, "a wave keeps its size");
  s.update(2.52, 1);
  const [vx, vy] = s.velocity(12, 0);
  check(Math.hypot(vx, vy) < 1.2 * w && Math.hypot(vx, vy) > 0.6 * w, `water in a 1 m wave moves at about ω a: ${Math.hypot(vx, vy)} against ${w}`);
}

// Still water: a floating thing settles with its own weight of water displaced, the right way up.
const still = { height: () => 0, velocity: () => [0, 0, 0] };
for (const kind of ["crate", "buoy", "boat"]) {
  const f = new Float(kind, [0, 1, 0], 0.3);
  f.w = [0.4, 0, 0.3];
  for (let i = 0; i < 60 * 60; i++) f.step(1 / 60, still);
  check(Math.hypot(...f.v) < 0.02 && Math.hypot(...f.w) < 0.02, `${kind}: still moving after a minute (${Math.hypot(...f.v)}, ${Math.hypot(...f.w)})`);
  if (kind !== "crate") check(f.axes()[1][1] > 0.99, `${kind}: should float upright (${f.axes()[1][1]})`);
  if (kind === "crate") {
    const [a, b, c] = SHAPES.crate.size;
    near(f.under, SHAPES.crate.mass / (1025 * a * b * c), 0.02, "crate: share under water");
  }
}

console.log(`gpu ocean: ${failures} failures`);
if (failures > 0) process.exit(1);
