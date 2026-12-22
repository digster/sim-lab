// The stage all plants here grow on: a lit floor, wood as rods and leaves as
// folded blades, gathered into two arrays and drawn in two calls however many
// there are.

import type { Ui } from "./kit.ts";
import { cylinder, type Geometry, norm, sphere, type V3, View3 } from "./view3.ts";

export type Colour = readonly [number, number, number];
export const BARK: Colour = [0.36, 0.26, 0.18];
export const TWIG: Colour = [0.33, 0.4, 0.2];

/** A leaf a unit long and half as wide, folded along its middle; stalk at the origin, tip along +y, face to +z. */
function blade(): Geometry {
  const p: V3[] = [[0, 0, 0], [-0.24, 0.42, 0.1], [0, 0.45, 0], [0.24, 0.42, 0.1], [0, 1, -0.06]];
  const positions: number[] = [];
  const normals: number[] = [];
  for (const [a, b, c] of [[0, 2, 1], [1, 2, 4], [0, 3, 2], [3, 4, 2]] as const) {
    const [q, r, s] = [p[a]!, p[b]!, p[c]!];
    const u = [r[0] - q[0], r[1] - q[1], r[2] - q[2]] as const;
    const v = [s[0] - q[0], s[1] - q[1], s[2] - q[2]] as const;
    const n = norm([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
    positions.push(...q, ...r, ...s);
    normals.push(...n, ...n, ...n);
  }
  return { positions, normals };
}

export class Plants {
  private wood = new Float32Array(16 * 4096);
  private leaves = new Float32Array(16 * 4096);
  rods = 0;
  blades = 0;
  /** The box round everything, to stand back from. */
  low: V3 = [0, 0, 0];
  high: V3 = [0, 1, 0];

  clear(): void {
    this.rods = this.blades = 0;
    this.low = [-0.2, 0, -0.2];
    this.high = [0.2, 0.3, 0.2];
  }
  private room(a: Float32Array<ArrayBuffer>, n: number): Float32Array<ArrayBuffer> {
    if ((n + 1) * 16 <= a.length) return a;
    const b = new Float32Array(a.length * 2);
    b.set(a);
    return b;
  }
  /** A length of wood from a to b, r thick. */
  rod(ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, c: Colour): void {
    this.wood = this.room(this.wood, this.rods);
    const o = this.wood;
    const k = this.rods++ * 16;
    const [dx, dy, dz] = [bx - ax, by - ay, bz - az];
    const l = Math.hypot(dx, dy, dz) || 1e-9;
    // Any two directions square to it will do for a round thing.
    let [ux, uy, uz] = Math.abs(dy) < 0.9 * l ? [dz, 0, -dx] : [0, -dz, dy];
    const m = Math.hypot(ux, uy, uz) || 1;
    [ux, uy, uz] = [ux / m, uy / m, uz / m];
    const [vx, vy, vz] = [(uy * dz - uz * dy) / l, (uz * dx - ux * dz) / l, (ux * dy - uy * dx) / l];
    // A little longer than it is, so that bends have no gaps.
    const g = 1 + (r * 0.5) / l;
    o[k] = ux * r;
    o[k + 1] = dx * g;
    o[k + 2] = vx * r;
    o[k + 3] = ax;
    o[k + 4] = uy * r;
    o[k + 5] = dy * g;
    o[k + 6] = vy * r;
    o[k + 7] = ay;
    o[k + 8] = uz * r;
    o[k + 9] = dz * g;
    o[k + 10] = vz * r;
    o[k + 11] = az;
    o[k + 12] = c[0];
    o[k + 13] = c[1];
    o[k + 14] = c[2];
    o[k + 15] = 1;
    this.reach(bx, by, bz);
  }
  private reach(x: number, y: number, z: number): void {
    const { low, high } = this;
    if (x < low[0]) low[0] = x;
    if (y < low[1]) low[1] = y;
    if (z < low[2]) low[2] = z;
    if (x > high[0]) high[0] = x;
    if (y > high[1]) high[1] = y;
    if (z > high[2]) high[2] = z;
  }
  /** A leaf at p, pointing along d, its face towards f as nearly as it can. */
  leaf(p: ArrayLike<number>, d: V3, f: V3, size: number, c: Colour): void {
    this.leaves = this.room(this.leaves, this.blades);
    const o = this.leaves;
    const k = this.blades++ * 16;
    const y = norm(d);
    const along = f[0] * y[0] + f[1] * y[1] + f[2] * y[2];
    let z: V3 = [f[0] - along * y[0], f[1] - along * y[1], f[2] - along * y[2]];
    z = Math.hypot(...z) < 1e-3 ? norm([y[1], -y[0], 0.01]) : norm(z);
    const x: V3 = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]];
    for (let i = 0; i < 3; i++) {
      o[k + i * 4] = x[i]! * size;
      o[k + i * 4 + 1] = y[i]! * size;
      o[k + i * 4 + 2] = z[i]! * size;
      o[k + i * 4 + 3] = p[i]!;
    }
    o[k + 12] = c[0];
    o[k + 13] = c[1];
    o[k + 14] = c[2];
    o[k + 15] = 1;
    this.reach(p[0]!, p[1]!, p[2]!);
  }
  draw(view: View3): void {
    view.instances("rod", this.wood, this.rods, { gloss: 0.05 });
    view.instances("leaf", this.leaves, this.blades, { gloss: 0.25 });
  }
}
/** A view with the meshes plants need, in daylight. */
export function daylight(lab: Lab, distance = 6): View3 {
  const view = new View3(lab, { target: [0, 1, 0], distance, yaw: 30, pitch: 12, fov: 34 });
  view.skyLow = [0.63, 0.7, 0.74];
  // Hardly bluer above, so that the far floor, which fades into the lower colour, has no edge.
  view.skyHigh = [0.6, 0.685, 0.745];
  view.sun = norm([0.5, 0.75, 0.35]);
  view.mesh("rod", cylinder(1, 1, 7));
  view.mesh("leaf", blade());
  view.mesh("ball", sphere(10));
  return view;
}
/** The hint, on a strip dark enough to read it by day. */
export function footer(ui: Ui, text: string): void {
  ui.box(0, ui.h - 20, ui.w, 20, "rgba(16, 19, 27, 0.72)", 0);
  ui.hint(text);
}
/** Eases the camera to where the whole plant fits, unless a hand has moved it. */
export function stand(view: View3, plants: Plants, ease: number, zoomed: number, shift = 0.13): void {
  const { low, high } = plants;
  const tall = high[1] - low[1];
  const wide = Math.max(high[0] - low[0], high[2] - low[2]);
  const want = (Math.max(tall, wide * 0.85) * 1.95 + 0.5) * zoomed;
  const c = view.camera;
  c.distance += (want - c.distance) * ease;
  // A little to the left of the middle, so that the plant stands clear of the panel.
  const y = (c.yaw * Math.PI) / 180;
  const aside: V3 = [-Math.cos(y), 0, Math.sin(y)].map((v) => v * c.distance * shift) as V3;
  for (let k = 0; k < 3; k++) c.target[k]! += ((low[k]! + high[k]!) / 2 + aside[k]! - c.target[k]!) * ease;
  view.reach = Math.max(2, Math.max(tall, wide) * 1.4);
}
