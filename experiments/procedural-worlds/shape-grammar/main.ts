/// <reference path="../../../sdk/web/simlab.d.ts" />
// Shape Grammar: a building worked out from one box by rules, stage by stage.

import { C, num, type Params, Ui } from "../shared/kit.ts";
import { box, cylinder, type Geometry, norm, type V3, View3 } from "../shared/view3.ts";
import { derive, type Part, type Shape, STYLES } from "./grammar.ts";

let view: View3;
let made = "";
let parts: Part[] = [];
let info = { rules: 0, byLevel: [] as number[], ms: 0 };
let grown = 0;
let again = 0;
let arrays = { box: new Float32Array(0), shine: new Float32Array(0), gable: new Float32Array(0), hip: new Float32Array(0) };
let counts = { box: 0, shine: 0, gable: 0, hip: 0 };
const STAGES = ["a plot", "blocks", "fronts and a roof", "floors", "bays", "walls and windows", "frames and glass"];

/** A roof over a unit box, ridge along x, its ends drawn in by `hip`. */
function roof(hip: number): Geometry {
  const p: V3[] = [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1], [hip, 1, 0.5], [1 - hip, 1, 0.5]];
  const positions: number[] = [];
  const normals: number[] = [];
  for (const f of [[0, 1, 5], [0, 5, 4], [2, 3, 4], [2, 4, 5], [0, 4, 3], [1, 2, 5], [0, 3, 2], [0, 2, 1]] as const) {
    const [a, b, c] = f.map((i) => p[i]!) as [V3, V3, V3];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
    const n = norm([-(u[1] * v[2] - u[2] * v[1]), -(u[2] * v[0] - u[0] * v[2]), -(u[0] * v[1] - u[1] * v[0])]);
    positions.push(...a, ...b, ...c);
    normals.push(...n, ...n, ...n);
  }
  return { positions, normals };
}
export function setup(lab: Lab): void {
  view = new View3(lab, { target: [0, 7, 0], distance: 46, yaw: 32, pitch: 14, fov: 34 });
  view.reach = 30;
  view.skyLow = [0.62, 0.69, 0.75];
  view.skyHigh = [0.58, 0.67, 0.76];
  view.sun = norm([0.55, 0.62, 0.55]);
  view.mesh("box", box([0, 0, 0], [1, 1, 1]));
  view.mesh("gable", roof(0));
  view.mesh("hip", roof(0.3));
  view.mesh("rod", cylinder());
}
const ACROSS: V3[] = [[1, 0, 0], [0, 0, -1], [-1, 0, 0], [0, 0, 1]];
const INWARD: V3[] = [[0, 0, -1], [-1, 0, 0], [0, 0, 1], [1, 0, 0]];

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const style = STYLES[String(params.style)] ?? STYLES.Boulevard!;
  const floors = Math.round(num(params, "floors", 5));
  const row = Math.round(num(params, "row", 1));
  const seed = Math.round(num(params, "seed", 1)) + again;
  const [wide, deep] = [num(params, "wide", 16), num(params, "deep", 13)];
  // Stage by stage, then resting at the last one asked for.
  const last = Math.round(num(params, "depth", 7));
  grown = Math.min(last, grown + lab.delta * num(params, "speed", 1));
  const depth = params.grow === false ? last : Math.floor(grown + 1e-6);
  const key = JSON.stringify([params.style, floors, row, seed, wide, deep, depth, params.apart]);
  if (key !== made) {
    made = key;
    const from = performance.now();
    parts = [];
    info = { rules: 0, byLevel: [], ms: 0 };
    const gap = style.roofing === "gable" || style.roofing === "hip" ? 3 : style.curtain ? 6 : 0;
    const pitch = wide + gap;
    for (let k = 0; k < row; k++) {
      const x = (k - (row - 1) / 2) * pitch;
      const plot: Shape = { name: "Plot", at: [x - wide / 2, 0, deep / 2], size: [wide, 1, deep], turn: 0, level: 0, floor: 0, no: k, last: true };
      const own = floors + (row > 1 ? ((k * 7 + seed) % 3) - 1 : 0);
      const tone = 1 - 0.1 * ((k * 5 + seed) % 3);
      const r = derive(plot, { style: row > 1 ? { ...style, wall: style.wall.map((v) => v * tone) as V3 } : style, floors: Math.max(1, own), seed: seed * 53 + k }, depth);
      parts.push(...r.parts);
      info.rules += r.rules;
      r.byLevel.forEach((n, i) => (info.byLevel[i] = (info.byLevel[i] ?? 0) + n));
    }
    info.ms = performance.now() - from;
    fill(num(params, "apart", 0), floors * style.floor);
  }
  const c = view.camera;
  const tall = floors * style.floor + style.ground;
  const ease = 1 - Math.exp(-lab.delta * 2);
  const want = Math.max(tall * 1.55, wide * row * 1.3, 18) + 14;
  if (!moved) c.distance += (want - c.distance) * ease;
  c.target[1] += (tall * 0.46 - c.target[1]) * ease;
  view.reach = Math.max(24, tall * 1.1, wide * row * 0.8);
  if (params.turn !== false) c.yaw += lab.delta * 6;
  view.begin(lab);
  view.floor(0, [0.46, 0.47, 0.46]);
  view.instances("box", arrays.box, counts.box, { gloss: 0.08 });
  view.instances("box", arrays.shine, counts.shine, { gloss: 1 });
  view.instances("gable", arrays.gable, counts.gable, { gloss: 0.05 });
  view.instances("hip", arrays.hip, counts.hip, { gloss: 0.05 });
  view.end(lab);
  view.overlay(lab, (ctx) => {
    const ui = new Ui(ctx, lab);
    const under = ui.panel(10, 10, 220, "Shape Grammar", `stage ${depth}: ${STAGES[Math.min(depth, STAGES.length - 1)]}`, [
      ["shapes built", parts.length.toLocaleString("en-GB")],
      ["rules applied", info.rules.toLocaleString("en-GB")],
      ["worked out in", `${info.ms.toFixed(0)} ms`],
    ]);
    if (ui.h - under > 150) {
      ui.box(10, under + 8, 220, 20 + info.byLevel.length * 14);
      const most = Math.max(...info.byLevel, 1);
      info.byLevel.forEach((n, i) => {
        ui.text(STAGES[i] ?? `stage ${i}`, 20, under + 26 + i * 14, { size: 10, colour: i <= depth ? C.text : C.dim });
        ui.text(n.toLocaleString("en-GB"), 220, under + 26 + i * 14, { size: 10, colour: C.dim, align: "right" });
        ctx.fillStyle = "rgba(110, 160, 230, 0.25)";
        ctx.fillRect(18 * ui.u, (under + 17 + i * 14) * ui.u, (204 * Math.log1p(n) * ui.u) / Math.log1p(most), 12 * ui.u);
      });
    }
    ui.box(0, ui.h - 20, ui.w, 20, "rgba(16, 19, 27, 0.72)", 0);
    ui.hint("drag to look round · scroll to go nearer · G: from the plot again · R: another");
  });
}
/** Writes every part as an instance; pulled apart from the middle if asked. */
function fill(apart: number, tall: number): void {
  const n = parts.length * 16;
  arrays = { box: new Float32Array(n), shine: new Float32Array(n), gable: new Float32Array(n), hip: new Float32Array(n) };
  counts = { box: 0, shine: 0, gable: 0, hip: 0 };
  for (const p of parts) {
    let [a, d] = [ACROSS[p.turn]!, INWARD[p.turn]!];
    let [w, dd] = [p.size[0], p.size[2]];
    let at: V3 = [...p.at];
    if (p.kind !== "box" && dd > w) {
      // The ridge runs along the longer way: stand the roof on its other side.
      at = [at[0] + a[0] * w, at[1], at[2] + a[2] * w];
      [a, d] = [d, [-a[0], 0, -a[2]]];
      [w, dd] = [dd, w];
    }
    if (apart > 0) {
      const m: V3 = [at[0] + (a[0] * w + d[0] * dd) / 2, at[1] + p.size[1] / 2 - tall / 2, at[2] + (a[2] * w + d[2] * dd) / 2];
      at = [at[0] + m[0] * apart, at[1] + (m[1] + tall / 2) * apart, at[2] + m[2] * apart];
    }
    const to = p.kind !== "box" ? p.kind : p.gloss > 0.5 ? "shine" : "box";
    arrays[to].set([a[0] * w, 0, d[0] * dd, at[0], 0, p.size[1], 0, at[1], a[2] * w, 0, d[2] * dd, at[2], ...p.colour, 1], counts[to]++ * 16);
  }
}
let moved = false;
export function pointer(event: LabPointerEvent): void {
  if (event.kind === "wheel") moved = true;
  view?.pointer(event);
}
export function key(event: LabKeyEvent): void {
  if (event.kind !== "down") return;
  if (event.code === "KeyR") again++;
  if (event.code === "KeyG" || event.code === "KeyR") grown = 0;
  if (event.code === "KeyG") moved = false;
}
