// Camera and Lens Simulation: the prescriptions have the focal lengths they
// should, exact rays agree with small-angle optics where they must and
// disagree where real lenses do, the shader's table is the sketches', and
// coatings and ghosts follow the formulas.
import fs from "node:fs";
import path from "node:path";
import { bundle, ideal, index, irisFor, land, LENSES, LINES, sharpest, trace, vertices } from "../shared/lens.ts";
import { Bench } from "../lens-bench/bench.ts";
import { bounce, brightness, ghosts, reflectance } from "../flare/ghosts.ts";

let failures = 0;
const check = (ok, what) => {
  if (!ok) {
    failures++;
    console.log("FAIL:", what);
  }
};
const near = (a, b, tolerance, what) => check(Math.abs(a - b) <= tolerance, `${what}: ${a} against ${b}`);

const focal = { "Single lens": 50.6, Achromat: 50.6, Triplet: 50, "Double Gauss": 50.4, "Wide angle": 22, Fisheye: 10 };
for (const [name, lens] of Object.entries(LENSES)) {
  const p = ideal(lens);
  near(p.focal, focal[name], 0.15, `${name}: focal length`);
  // A ray hugging the axis crosses it where small-angle optics says.
  const r = trace(lens, [0, 0.01, -50], [0, 0, 1], LINES.d, 100);
  const last = r.points.at(-1);
  near(last[2] - (last[1] * r.dir[2]) / r.dir[1] - vertices(lens).at(-1), p.back, 1e-3, `${name}: back focus`);
  // Focused nearer, the film moves back as 1/f = 1/s + 1/v demands: (s − f)(v − f) = f², measured from the focal points.
  const s = 2000;
  const front = ideal([...lens].reverse().map((f, i, all) => ({ ...f, r: -f.r, t: all[i + 1]?.t ?? 0, n: all[i + 1]?.n ?? 1, V: all[i + 1]?.V ?? 0 }))).back;
  near((s - front) * (ideal(lens, s).film - p.back), p.focal ** 2, p.focal ** 2 * 1e-6, `${name}: Newton's lens equation`);
  // The iris lets through a pencil focal / N wide.
  const iris = irisFor(lens, 8);
  near(Math.abs(p.focal / (2 * iris * p.scale)), 8, 1e-9, `${name}: f/8`);
  // Refraction at the first face obeys Snell's law with the angles measured there.
  const o = trace(lens, [3, 2, -40], [0, 0.05, Math.sqrt(1 - 0.0025)], LINES.F, 100);
  const a = o.points[0];
  const b = o.points[1];
  const n = [a[0] / lens[0].r, a[1] / lens[0].r, (a[2] - lens[0].r) / lens[0].r];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const out = [0, 1, 2].map((i) => (b[i] - a[i]) / l);
  const sin = (d) => Math.hypot(d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]);
  near(sin([0, 0.05, Math.sqrt(1 - 0.0025)]), index(lens[0].n, lens[0].V, LINES.F) * sin(out), 1e-9, `${name}: Snell's law`);
}

// More glasses, better pictures: spot sizes at f/4.5 fall from one lens to three.
const spot = (name, degrees) => {
  const lens = LENSES[name];
  const iris = irisFor(lens, 4.5);
  const film = sharpest(lens, iris);
  const at = Object.values(LINES).flatMap((w) => bundle(lens, degrees, w, iris, 8).map((r) => land(lens, r, film)));
  const y = at.reduce((s, p) => s + p[1], 0) / at.length;
  return Math.sqrt(at.reduce((s, p) => s + p[0] ** 2 + (p[1] - y) ** 2, 0) / at.length);
};
check(spot("Achromat", 0) < spot("Single lens", 0) / 4, "an achromat should be far sharper than one glass in the middle");
check(spot("Triplet", 14) < spot("Achromat", 14) / 5, "a triplet should be far sharper than an achromat off the axis");
// Colour: one glass brings blue to a focus f / V nearer than red.
near(ideal(LENSES["Single lens"], Infinity, LINES.C).back - ideal(LENSES["Single lens"], Infinity, LINES.F).back, 50.6 / 64.2, 0.06, "colour error of a single lens over f / V");

// The shader's table is lens.ts's.
{
  const text = fs.readFileSync(path.join(import.meta.dirname, "../shared/lenses.glsl"), "utf8");
  const all = Object.values(LENSES).flat();
  const rows = [...text.matchAll(/^    vec4\(([^)]*)\)/gm)].map((m) => m[1].split(",").map(Number));
  const widths = text.match(/WIDTH\[\d+\] = float\[\d+\]\(([^)]*)\)/)[1].split(",").map(Number);
  check(rows.length === all.length && widths.length === all.length, `lenses.glsl lists ${rows.length} surfaces, lens.ts ${all.length}`);
  all.forEach((f, i) => {
    [f.r, f.t, f.n, f.V].forEach((v, k) => near(rows[i][k], v, 1e-9, `lenses.glsl surface ${i}, number ${k}`));
    near(widths[i], f.d, 1e-9, `lenses.glsl width ${i}`);
  });
}

// Reflections: bare glass by Fresnel's formula, and a quarter-wave layer's by the textbook one.
near(reflectance(1, 1.517, 1, 0.55, 0), ((1.517 - 1) / (1.517 + 1)) ** 2, 1e-12, "bare glass");
near(reflectance(1, 1.517, 1, 0.55, 1.38), ((1.38 ** 2 - 1.517) / (1.38 ** 2 + 1.517)) ** 2, 1e-12, "one layer of magnesium fluoride, green");
near(reflectance(1, 1.517, 1, 0.55, Math.sqrt(1.517)), 0, 1e-12, "a perfect single layer");
check(reflectance(1, 1.517, 1, 0.42, 1.38) > 1.2 * reflectance(1, 1.517, 1, 0.55, 1.38), "coated glass should reflect more violet than green");
// Between the faces of a flat plate, two reflections leave the direction alone.
{
  const plate = [{ r: 0, t: 5, n: 1.5, V: 60, d: 40 }, { r: 0, t: 5, n: 1, V: 0, d: 40 }, { r: 0, t: 0, n: 1, V: 0, d: 40, stop: true }];
  const d = [0, Math.sin(0.2), Math.cos(0.2)];
  const r = bounce(plate, { far: 1, near: 0 }, [0, -2, -3], d, LINES.d, 20, 0);
  check(r.through && Math.hypot(...r.dir.map((v, i) => v - d[i])) < 1e-12, "a plate's ghost keeps its direction");
  // Out sideways by twice the plate's thickness times the tangent inside.
  const straight = trace(plate, [0, -2, -3], d, LINES.d, 20);
  near(r.points.at(-1)[1] - straight.points.at(-1)[1], 2 * 5 * Math.tan(Math.asin(Math.sin(0.2) / 1.5)), 1e-9, "a plate's ghost is shifted by 2 t tan θ");
}
check(ghosts(LENSES["Double Gauss"]).length === 45, `a double Gauss has 45 ghosts, not ${ghosts(LENSES["Double Gauss"]).length}`);
{
  const lens = LENSES["Double Gauss"];
  const iris = irisFor(lens, 4);
  const film = sharpest(lens, iris);
  const light = [0, -Math.sin(0.15), Math.cos(0.15)];
  const total = (coat) => ghosts(lens).reduce((s, g) => s + brightness(lens, g, light, iris, film, coat), 0);
  check(total(1.38) < total(0) / 5, `a coating should cut the ghosts at least five times (${total(0) / total(1.38)})`);
}

// The bench: sliding a glass keeps the lens's length and never makes glasses overlap.
{
  const b = new Bench(LENSES.Triplet);
  const length = vertices(b.lens).at(-1);
  b.slide(2, 100);
  near(vertices(b.lens).at(-1), length, 1e-9, "length after sliding the middle glass");
  check(b.lens.every((f, i) => i === b.lens.length - 1 || f.t > 0), "sliding made surfaces overlap");
  b.picked = 0;
  b.add(true);
  check(b.lens.length === 9 && ideal(b.lens).focal < 50, "another converging glass shortens the focal length");
  b.remove();
  check(b.lens.length === 7, "taking it out again");
  for (let i = 0; i < 500; i++) b.bend(1, 0.001);
  check(Number.isFinite(ideal(b.lens).focal) && b.lens.every((f) => f.r === 0 || Math.abs(f.r) >= 0.62 * f.d - 1e-9), "a face cannot be bent past what its width allows");
}

console.log(`lenses: ${failures} failures`);
if (failures > 0) process.exit(1);
