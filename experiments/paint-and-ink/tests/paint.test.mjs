// Paint and Ink: spectra that mix as pigments do; and, where the shaders can be
// run on the processor (g++, GLM and uv; see scripts/headless/glsl_cpu.py), that
// no pigment, ink or water comes from nowhere or gets lost.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { asGlass, asLight, asPaint, asPaintOfThree, BANDS, eye, hue, PIGMENTS, ratio, seen, thick, wave } from "../mixing/spectra.ts";

let failures = 0;
const check = (ok, what) => {
  if (!ok) {
    failures++;
    console.log("FAIL:", what);
  }
};
const near = (a, b, tolerance, what) => check(Math.abs(a - b) <= tolerance, `${what}: ${a} against ${b}`);
const of = (name) => PIGMENTS.find((p) => p.name === name);

// ---- Spectra
near(thick(ratio(0.37)), 0.37, 1e-12, "a thick layer and its ratio undo each other");
seen(new Float64Array(BANDS).fill(1)).forEach((v) => near(v, 1, 1e-9, "a thing that reflects all is white"));
seen(new Float64Array(BANDS).fill(0.4)).forEach((v) => near(v, 0.4, 1e-9, "and one that reflects part of all is grey"));
check([400, 450, 550, 600].map((l) => eye(l).indexOf(Math.max(...eye(l)))).join() === "2,2,1,0", "the eye's curves peak where they should");
check(wave(BANDS - 1) === 700, "up to 700 nm");
for (const p of PIGMENTS) {
  asPaint(p, p, 0.3).forEach((v, i) => near(v, p.reflects[i], 1e-9, `${p.name} mixed with itself stays as it is`));
  asPaint(p, of("Bone black"), 0).forEach((v, i) => near(v, p.reflects[i], 1e-9, "and with nothing of another too"));
}
{
  const [yellow, blue, white, red, ultramarine] = ["Cadmium yellow", "Phthalo blue", "Titanium white", "Cadmium red", "Ultramarine"].map(of);
  const green = hue(seen(asPaint(yellow, blue, 0.5)));
  check(green.hue > 90 && green.hue < 170, `yellow and blue paint make green (${green.hue.toFixed(0)}°)`);
  check(hue(asLight(yellow, blue, 0.5)).hue < 70, "yellow and blue light do not");
  // Two paints that scatter alike make a mixture darker, at every wavelength, than the mean of their lights.
  for (const a of PIGMENTS) for (const b of PIGMENTS) asPaint({ ...a, scatters: 1 }, { ...b, scatters: 1 }, 0.5).forEach((v, i) => check(v <= (a.reflects[i] + b.reflects[i]) / 2 + 1e-9, `${a.name} and ${b.name} mixed are not lighter`));
  // Tinting: a tenth of blue in white is far bluer than a tenth of the way.
  const tint = seen(asPaint(white, blue, 0.3));
  check(tint[0] < 0.7 * (0.7 * seen(white.reflects)[0] + 0.3 * seen(blue.reflects)[0]), "a little blue goes a long way in white");
  check(hue(seen(asPaint(yellow, ultramarine, 0.5))).strong < green.strong, "ultramarine makes a duller green than phthalo blue");
  asGlass(red, blue, 0.5).forEach((v, i) => near(v, red.reflects[i] * blue.reflects[i], 1e-12, "two glasses take what each takes"));
  check(asPaintOfThree(yellow, blue, 0.5).every((v) => v >= 0 && v <= 1), "three numbers stay within bounds");
}
// ---- The shaders, on the processor
const repo = resolve(import.meta.dirname, "../../..");
const able = () => {
  try {
    execFileSync("uv", ["--version"], { stdio: "ignore" });
    execFileSync("g++", ["--version"], { stdio: "ignore" });
    return ["/usr/include", "/usr/local/include", "/opt/homebrew/include"].some((d) => existsSync(join(d, "glm/glm.hpp")));
  } catch {
    return false;
  }
};
if (!able()) console.log("paint-and-ink: the shaders' part skipped (it needs uv, g++ and GLM)");
else {
  const dir = mkdtempSync(join(tmpdir(), "simlab-paint-"));
  /** Runs a shader for so many steps; the sums over its buffers, channel by channel. */
  const run = (alg, steps, dumps, ...params) => {
    const files = dumps.map((d) => join(dir, `${alg}-${d}`));
    execFileSync("uv", ["run", "-q", "--project", "sdk/python", "python", "scripts/headless/glsl_cpu.py", `paint-and-ink/${alg}`, join(dir, "x.png"), ...params, "--steps", String(steps), ...dumps.flatMap((d, i) => ["--dump", `${d}:${files[i]}`])], { cwd: repo });
    return files.map((f) => {
      const raw = readFileSync(f);
      const v = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
      const s = [0, 0, 0, 0];
      v.forEach((q, i) => (s[i % 4] += q));
      return s;
    });
  };
  const wet = run("watercolour", 580, ["settled", "afloat"], "start=Swatches", "tilt=2", "drying=0.2");
  const later = run("watercolour", 820, ["settled", "afloat"], "start=Swatches", "tilt=2", "drying=0.2");
  for (let c = 0; c < 4; c++) near((later[0][c] + later[1][c]) / (wet[0][c] + wet[1][c]), 1, 1e-4, "watercolour keeps its pigment");
  check(wet[1][0] > 0.02 * wet[0][0], "while some of it was still afloat");
  const drops = run("ink", 260, ["stain", "water"], "start=Drops", "drying=0");
  const spread = run("ink", 460, ["stain", "water"], "start=Drops", "drying=0");
  near((spread[0][0] + spread[0][2]) / (drops[0][0] + drops[0][2]), 1, 1e-4, "ink is kept");
  near(spread[1][0] / drops[1][0], 1, 1e-4, "and, where none dries, water");
  rmSync(dir, { recursive: true });
}

console.log(`paint-and-ink: ${failures} failures`);
if (failures > 0) process.exit(1);
