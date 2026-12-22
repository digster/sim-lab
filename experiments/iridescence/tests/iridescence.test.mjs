// Light and thin layers against what is known in closed form; and the shaders'
// version of the same sums against this one, where it can be run (uv, g++, GLM).
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { colourOf, onScreen, pile, seen } from "../layers/optics.ts";

let failures = 0;
const check = (ok, what) => {
  if (!ok) {
    failures++;
    console.log("FAIL:", what);
  }
};
const near = (a, b, tolerance, what) => check(Math.abs(a - b) <= tolerance, `${what}: ${a} against ${b}`);

// ---- One boundary: Fresnel's formulas
near(pile([], [1.5, 0], 550, 1).back, 0.04, 1e-12, "glass sends back 4%");
{
  const [c1, n] = [Math.cos(1.0), 1.5];
  const c2 = Math.sqrt(1 - Math.sin(1.0) ** 2 / n ** 2);
  const rs = (c1 - n * c2) / (c1 + n * c2);
  const rp = (n * c1 - c2) / (n * c1 + c2);
  near(pile([], [n, 0], 550, c1).back, (rs * rs + rp * rp) / 2, 1e-12, "and more at a slant");
}
near(pile([], [0.13, 3.3], 550, 1).back, ((0.13 - 1) ** 2 + 3.3 ** 2) / ((0.13 + 1) ** 2 + 3.3 ** 2), 1e-12, "silver");
// ---- One film: Airy's formula
for (const wave of [420, 550, 680]) {
  const [n, d] = [1.33, 300];
  const r = (1 - n) / (1 + n);
  const phase = (4 * Math.PI * n * d) / wave;
  near(pile([{ n: [n, 0], d }], [1, 0], wave, 1).back, (2 * r * r * (1 - Math.cos(phase))) / (1 + r ** 4 - 2 * r * r * Math.cos(phase)), 1e-12, "a soap film");
}
near(pile([{ n: [1.33, 0], d: 1e-6 }], [1, 0], 550, 1).back, 0, 1e-12, "a film of no thickness is not there");
near(pile([{ n: [Math.sqrt(1.5), 0], d: 550 / 4 / Math.sqrt(1.5) }], [1.5, 0], 550, 1).back, 0, 1e-12, "a quarter wave of the right index hides glass");
// ---- Many: a mirror of quarter waves
{
  const [a, b, g, N] = [2.45, 1.38, 1.52, 6];
  const layers = Array.from({ length: N }, () => [{ n: [a, 0], d: 550 / 4 / a }, { n: [b, 0], d: 550 / 4 / b }]).flat();
  const k = g * (b / a) ** (2 * N);
  // Light meets a, b, a, b ... and the ground: for quarter waves each pair turns the index below by (a/b)^2.
  const y = g * (a / b) ** (2 * N);
  near(pile(layers, [g, 0], 550, 1).back, ((1 - y) / (1 + y)) ** 2, 1e-9, "a mirror of quarter waves");
  check(k < 1, "and a strong one");
  // Nothing is lost in clear layers, at any slant and wavelength; something always is where they soak light up.
  for (const wave of [400, 500, 600, 700]) for (const cosine of [1, 0.7, 0.3]) {
    const r = pile(layers, [g, 0], wave, cosine);
    near(r.back + r.through, 1, 1e-9, "clear layers lose nothing");
    const dull = pile(layers.map((l) => ({ ...l, n: [l.n[0], 0.03] })), [g, 0], wave, cosine);
    check(dull.back + dull.through < 1 && dull.back >= 0 && dull.back <= 1, "soaking layers make no light");
  }
}
// ---- Colours by structure
const strongest = (f) => {
  let best = 380;
  for (let l = 380; l <= 720; l += 2) if (f(l) > f(best)) best = l;
  return best;
};
const wing = (gap, cosine = 1, times = 1) => (wave) => {
  const chitin = gap + 0.75 * (1.56 - gap);
  const layers = Array.from({ length: 8 }, () => [{ n: [chitin / gap, 0.008 / gap], d: 90 * times }, { n: [1, 0], d: 102 * times }]).flat();
  return pile(layers, [1.56 / gap, 0.06 / gap], wave / gap, cosine).back;
};
{
  const [air, alcohol, oil] = [1, 1.36, 1.52].map((g) => strongest(wing(g)));
  near(air, 2 * (1.42 * 90 + 102), 14, "blue by the rule of thumb");
  check(air < 480 && alcohol > 520 && alcohol < 600, `a wing in alcohol turns from blue to green (${air}, ${alcohol} nm)`);
  check(wing(1.52)(oil) < 0.1 * wing(1)(air), "and in oil loses its colour");
  check(strongest(wing(1, 0.7)) < air - 40, "at a slant it goes towards violet");
}
seen(() => 1).forEach((v) => near(v, 1, 1e-12, "white is white"));
check(onScreen(colourOf(520)).every((v) => v >= 0 && v <= 255), "pure green is brought within the screen's colours");
check(onScreen(seen(wing(1)))[2] > onScreen(seen(wing(1)))[0] + 60, "the wing is blue on the screen");

// ---- The shader's table for the wing, against the same sums here
const able = () => {
  try {
    execFileSync("uv", ["--version"], { stdio: "ignore" });
    execFileSync("g++", ["--version"], { stdio: "ignore" });
    return ["/usr/include", "/usr/local/include", "/opt/homebrew/include"].some((d) => existsSync(join(d, "glm/glm.hpp")));
  } catch {
    return false;
  }
};
if (!able()) console.log("iridescence: the shaders' part skipped (it needs uv, g++ and GLM)");
else {
  const dir = mkdtempSync(join(tmpdir(), "simlab-iridescence-"));
  const file = join(dir, "table");
  execFileSync("uv", ["run", "-q", "--project", "sdk/python", "python", "scripts/headless/glsl_cpu.py", "iridescence/butterfly", join(dir, "x.png"), "uneven=0", "--steps", "1", "--dump", `table_:${file}`, "--size", "16x10"], { cwd: resolve(import.meta.dirname, "../../..") });
  const raw = readFileSync(file);
  const table = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
  for (const x of [255, 180, 90]) {
    const cosine = (x + 0.5) / 256;
    const want = [0, 0, 0];
    for (let i = 0; i < 40; i++) colourOf(384 + 8 * i).forEach((v, c) => (want[c] += (wing(1, cosine)(384 + 8 * i) * v) / 40));
    const white = Array.from({ length: 40 }, (_, i) => { const l = 384 + 8 * i; return Math.exp(-0.5 * ((l - 560) / (l < 560 ? 46 : 42)) ** 2); }).reduce((a, v) => a + v / 40, 0);
    want.forEach((v, c) => near(table[4 * x + c], v / white, 2e-3, `the shader's wing at a cosine of ${cosine.toFixed(2)}`));
  }
  rmSync(dir, { recursive: true });
}

console.log(`iridescence: ${failures} failures`);
if (failures > 0) process.exit(1);
