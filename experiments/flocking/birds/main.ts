/// <reference path="../../../sdk/web/simlab.d.ts" />
// Murmuration: a flock over fields at dusk, each bird going by its nearest
// few, and a falcon to try it.

import { C, clamp, num, type Params, Ui } from "../shared/kit.ts";
import { type Geometry, type V3, View3 } from "../shared/view3.ts";
import { Flock, type Rules } from "./flock.ts";

let view: View3;
let flock: Flock;
let made = "";
let owed = 0;
let groups = { count: 1, largest: 1 };
let looked = 0;
const past = { t: [] as number[], order: [] as number[], close: [] as number[] };
/** Where the camera looks: the flock's middle, followed gently. */
let at: V3 = [0, 32, 0];

/** Flat triangles, each lit by its own normal and seen from both sides. */
function facets(triangles: V3[][]): Geometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (const [a, b, c] of triangles as [V3, V3, V3][]) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1;
    for (const side of [1, -1]) {
      const from = positions.length / 3;
      for (const p of [a, b, c]) {
        positions.push(...p);
        normals.push((n[0]! / l) * side, (n[1]! / l) * side, (n[2]! / l) * side);
      }
      indices.push(...(side > 0 ? [from, from + 1, from + 2] : [from, from + 2, from + 1]));
    }
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices) };
}
export function setup(lab: Lab): void {
  view = new View3(lab, { target: at, distance: 58, yaw: 35, pitch: 8, fov: 42 });
  view.reach = 260;
  view.skyLow = [0.93, 0.62, 0.42];
  view.skyHigh = [0.16, 0.22, 0.4];
  view.sun = [0.75, 0.3, 0.35];
  // Nose along +z, wings along x, up y; a starling 40 cm across, drawn twice life size.
  const nose: V3 = [0, 0, 0.42];
  const tail: V3 = [0, 0.02, -0.42];
  const [l, r, top, low]: V3[] = [[-0.1, 0, 0.05], [0.1, 0, 0.05], [0, 0.1, 0.05], [0, -0.09, 0.08]] as V3[] as [V3, V3, V3, V3];
  view.mesh("body", facets([[nose, top!, r!], [nose, l!, top!], [nose, r!, low!], [nose, low!, l!], [tail, r!, top!], [tail, top!, l!], [tail, low!, r!], [tail, l!, low!], [[-0.12, 0.02, -0.5], tail, [0.12, 0.02, -0.5]]]));
  view.mesh("wing", facets([[[0, 0.03, 0.2], [0, 0.03, -0.18], [0.45, 0.03, -0.1]], [[0, 0.03, 0.2], [0.45, 0.03, -0.1], [0.42, 0.03, 0.16]], [[0.42, 0.03, 0.16], [0.45, 0.03, -0.1], [0.95, 0.03, -0.2]]]));
}
const rules = (p: Params): Rules => ({ apart: num(p, "apart", 1), along: num(p, "along", 1), together: num(p, "together", 1), heeds: p.heeds === "Everyone near" ? 0 : Math.round(num(p, "seven", 7)), sight: num(p, "sight", 4), speed: num(p, "speed", 10), turn: num(p, "turn", 14), range: 45 });

/** One bird's axes from the way it flies: nose, and a side that banks into its turn. */
function pose(out: Float32Array, k: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, ax: number, ay: number, az: number, flap: number, side: number, size: number, c: readonly number[]): void {
  const s = Math.hypot(vx, vy, vz) || 1;
  const [fx, fy, fz] = [vx / s, vy / s, vz / s];
  // Up is against its weight and into its turn.
  let [ux, uy, uz] = [ax * 0.9, 9.8 + ay * 0.5, az * 0.9];
  const d = ux * fx + uy * fy + uz * fz;
  [ux, uy, uz] = [ux - d * fx, uy - d * fy, uz - d * fz];
  const l = Math.hypot(ux, uy, uz) || 1;
  [ux, uy, uz] = [ux / l, uy / l, uz / l];
  let [rx, ry, rz] = [uy * fz - uz * fy, uz * fx - ux * fz, ux * fy - uy * fx];
  if (side !== 0) {
    // A wing: swung about the body by the beat.
    const [q, w] = [Math.cos(flap), Math.sin(flap)];
    [rx, ry, rz, ux, uy, uz] = [side * rx * q + ux * w, side * ry * q + uy * w, side * rz * q + uz * w, ux * q - side * rx * w, uy * q - side * ry * w, uz * q - side * rz * w];
  }
  out.set([rx * size, ux * size, fx * size, x, ry * size, uy * size, fy * size, y, rz * size, uz * size, fz * size, z, c[0]!, c[1]!, c[2]!, 1], k * 16);
}
let bodies = new Float32Array(0);
let wings = new Float32Array(0);

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const n = Math.round(num(params, "birds", 1200));
  if (String(n) !== made) {
    made = String(n);
    flock = new Flock(n, 1);
    bodies = new Float32Array(n * 16 + 16);
    wings = new Float32Array(n * 32 + 32);
    for (const k of ["t", "order", "close"] as const) past[k].length = 0;
  }
  if (params.falcon === true && !flock.falcon) flock.loose();
  if (params.falcon !== true) flock.falcon = null;
  const r = rules(params);
  owed += Math.min(lab.delta, 0.05);
  const DT = 1 / 60;
  const until = performance.now() + 22;
  while (owed >= DT && performance.now() < until) {
    owed -= DT;
    flock.step(DT, r);
  }
  owed = Math.min(owed, DT * 3);
  if (lab.time - looked > 0.5 || lab.time < looked) {
    looked = lab.time;
    groups = flock.groups();
    past.t.push(flock.time);
    past.order.push(flock.order() * 100);
    past.close.push(groups.largest * 100);
    if (past.t.length > 160) for (const k of ["t", "order", "close"] as const) past[k].shift();
  }

  const m = flock.middle();
  const ease = 1 - Math.exp(-lab.delta * 1.4);
  at = [0, 1, 2].map((k) => at[k]! + (m[k]! - at[k]!) * ease) as V3;
  view.camera.target = at;
  const { x, v, a } = flock;
  for (let i = 0; i < n; i++) {
    const k = i * 3;
    // Dark birds; those packed closest darkest, so that waves run through the flock.
    const g = 0.07 + 0.09 * clamp((flock.close[i]! - 1) / 2.5, 0, 1);
    const c = [g, g * 0.95, g * 1.1];
    // Climbing they beat hard, falling they hold their wings still.
    const effort = clamp(0.55 + v[k + 1]! * 0.14, 0.12, 1);
    const beat = Math.sin(flock.time * 34 + i * 2.4) * 0.75 * effort + 0.12;
    pose(bodies, i, x[k]!, x[k + 1]!, x[k + 2]!, v[k]!, v[k + 1]!, v[k + 2]!, a[k]!, a[k + 1]!, a[k + 2]!, 0, 0, 0.8, c);
    for (const side of [0, 1]) pose(wings, i * 2 + side, x[k]!, x[k + 1]!, x[k + 2]!, v[k]!, v[k + 1]!, v[k + 2]!, a[k]!, a[k + 1]!, a[k + 2]!, beat, side ? 1 : -1, 0.8, c);
  }
  let count = n;
  const f = flock.falcon;
  if (f) {
    const c = [0.5, 0.16, 0.08];
    const beat = f.rest > 0 ? Math.sin(flock.time * 14) * 0.5 : -0.9; // wings folded in the stoop
    pose(bodies, n, ...f.x, ...f.v, 0, 0, 0, 0, 0, 1.8, c);
    for (const side of [0, 1]) pose(wings, n * 2 + side, ...f.x, ...f.v, 0, 0, 0, beat, side ? 1 : -1, 1.8, c);
    count++;
  }
  view.begin(lab);
  view.floor(0, [0.2, 0.2, 0.17]);
  view.instances("body", bodies, count, { gloss: 0.1, shadow: false });
  view.instances("wing", wings, count * 2, { gloss: 0.1, shadow: false });
  view.end(lab);

  view.overlay(lab, (ctx) => {
    const ui = new Ui(ctx, lab);
    ui.panel(10, 10, 216, "Murmuration", `${n.toLocaleString("en-GB")} birds, ${r.heeds ? `each going by its nearest ${r.heeds}` : `each going by all within ${r.sight} m`}`, [
      ["flying one way", `${(flock.order() * 100).toFixed(0)}%`],
      ["groups", `${groups.count}`],
      ["in the largest", `${(groups.largest * 100).toFixed(0)}%`],
      ...(f ? ([["the falcon", f.rest > 0 ? "circling" : "stooping"]] as [string, string][]) : []),
    ]);
    const w = Math.min(230, ui.w * 0.36);
    ui.chart(ui.w - w - 10, 10, w, 118, {
      title: "Share of the birds (%)",
      series: [{ name: "one way", colour: C.orange, x: past.t, y: past.order }, { name: "in one group", colour: C.blue, x: past.t, y: past.close }],
      x: { min: past.t[0] ?? 0, max: Math.max((past.t[0] ?? 0) + 20, flock.time) },
      y: { min: 0, max: 105 },
      unit: "s",
    });
    ui.hint("drag to look round · scroll to go nearer · R: from the start");
  });
}
export function pointer(event: LabPointerEvent): void {
  view?.pointer(event);
}
export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") made = "";
}
