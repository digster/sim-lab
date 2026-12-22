// What stands in the tunnel, as signed distances: negative inside. Lengths
// are in lengths of the car. The wind blows along +x, so a car's nose is at
// x = 0 and its tail at x = 1; y is up from the road and z across.

import { clamp } from "../shared/kit.ts";

export interface Model {
  shape: string;
  /** Gap under the car, and the rear wing: angle (degrees), how far it stands above the boot, 0 for none. */
  ride: number;
  wing: number;
  lift: number;
  /** Angle of the wing shape (degrees). */
  attack: number;
}

/** A box between two corners with rounded edges. */
const box = (x: number, y: number, z: number, x0: number, y0: number, x1: number, y1: number, half: number, r: number): number => {
  const a = Math.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2 + r;
  const b = Math.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + r;
  const c = Math.abs(z) - half + r;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - r;
};
/** A side view (a convex outline, anticlockwise from the front bottom) pulled out sideways to a half-width that narrows with height. */
const outline = (x: number, y: number, z: number, pts: [number, number][], half: number, narrow: number, r: number): number => {
  let d = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const l = Math.hypot(ex, ey);
    d = Math.max(d, ((x - a[0]) * ey - (y - a[1]) * ex) / l);
  }
  const side = Math.abs(z) - half + narrow * Math.max(0, y - pts[0]![1]);
  const a = d + r;
  const b = side + r;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r;
};
const wheel = (x: number, y: number, z: number, cx: number, cz: number, r: number, w: number): number => Math.max(Math.hypot(x - cx, y - r) - r, Math.abs(Math.abs(z) - cz) - w);

/** A plate `chord` long, turned to push the car down as its angle grows, its leading edge at (x, y). */
function plate(x: number, y: number, z: number, x0: number, y0: number, chord: number, degrees: number, half: number, thick: number): number {
  const a = (degrees * Math.PI) / 180;
  const dx = x - x0;
  const dy = y - y0;
  const s = dx * Math.cos(a) + dy * Math.sin(a);
  const t = -dx * Math.sin(a) + dy * Math.cos(a);
  return Math.max(Math.abs(s - chord / 2) - chord / 2, Math.abs(t) - thick / 2, Math.abs(z) - half);
}

export function distance(m: Model, x: number, y: number, z: number): number {
  const g = m.ride;
  const thick = 0.024;
  let d: number;
  let tail: [number, number] | null = null; // where a rear wing would stand
  if (m.shape === "Ball") return Math.hypot(x - 0.5, y - 0.36, z) - 0.17;
  if (m.shape === "Wing") {
    // A plain rectangular wing: NACA 0015 section, tilted nose-up by `attack`, at `ride` over the road.
    const a = (m.attack * Math.PI) / 180;
    const dx = x - 0.5;
    const dy = y - (0.12 + 2 * g);
    const s = clamp(dx * Math.cos(a) - dy * Math.sin(a) + 0.25, 0, 0.5) / 0.5;
    const t = dx * Math.sin(a) + dy * Math.cos(a);
    const along = dx * Math.cos(a) - dy * Math.sin(a);
    const half = 0.5 * 5 * 0.17 * (0.2969 * Math.sqrt(s) - 0.126 * s - 0.3516 * s * s + 0.2843 * s ** 3 - 0.1015 * s ** 4);
    return Math.max(Math.abs(t) - Math.max(half, 0.011), Math.abs(along) - 0.25, Math.abs(z) - 0.42);
  }
  if (m.shape === "Lorry") {
    d = Math.min(box(x, y, z, 0, 0.055, 0.2, 0.36, 0.125, 0.025), box(x, y, z, 0.235, 0.09, 1, 0.42, 0.135, 0.008));
    d = Math.min(d, box(x, y, z, 0.05, 0.055, 0.98, 0.1, 0.05, 0.005));
    for (const c of [0.12, 0.32, 0.78, 0.87]) d = Math.min(d, wheel(x, y, z, c, 0.105, 0.045, 0.028));
    return d;
  }
  if (m.shape === "Ahmed body") {
    // The standard test body: a box with a rounded nose and a 25° slanted back.
    const h = 0.276;
    d = outline(x, y, z, [[0, g], [1, g], [1, g + h - 0.0898], [0.8074, g + h], [0, g + h]], 0.186, 0, 0.004);
    // The rounded nose: a box with a large radius, cut to the front part.
    const nose = box(x, y, z, 0, g, 0.6, g + h, 0.186, 0.095);
    return x < 0.3 ? nose : d;
  }
  if (m.shape === "Sports car") {
    d = outline(x, y, z, [[0.02, g], [0.98, g], [1, g + 0.17], [0.62, g + 0.185], [0.26, g + 0.12], [0, g + 0.055]], 0.215, 0.1, 0.02);
    d = Math.min(d, outline(x, y, z, [[0.3, g + 0.1], [0.92, g + 0.1], [0.9, g + 0.17], [0.66, g + 0.245], [0.52, g + 0.25], [0.31, g + 0.13]], 0.165, 0.45, 0.02));
    tail = [0.88, g + 0.17];
  } else {
    // A saloon: bonnet, cabin and boot.
    d = outline(x, y, z, [[0.02, g], [0.98, g], [1, g + 0.16], [0.8, g + 0.19], [0.25, g + 0.165], [0.01, g + 0.115]], 0.2, 0.08, 0.025);
    d = Math.min(d, outline(x, y, z, [[0.22, g + 0.13], [0.86, g + 0.13], [0.84, g + 0.19], [0.68, g + 0.3], [0.42, g + 0.31], [0.24, g + 0.17]], 0.18, 0.35, 0.02));
    tail = [0.88, g + 0.185];
  }
  for (const c of [0.19, 0.8]) d = Math.min(d, wheel(x, y, z, c, 0.17, 0.072, 0.03));
  if (tail && m.lift > 0) {
    d = Math.min(d, plate(x, y, z, tail[0], tail[1] + m.lift, 0.115, m.wing, 0.19, thick));
    // The posts that hold it.
    d = Math.min(d, box(x, y, Math.abs(z) - 0.12, tail[0] + 0.03, tail[1] - 0.03, tail[0] + 0.06, tail[1] + m.lift, 0.011, 0));
  }
  return d;
}

/**
 * The surface of a shape as triangles, by surface nets (Gibson, 1998): one
 * point in each cell the surface passes through, at the middle of its
 * crossings, joined across every crossed edge.
 */
export function surface(f: (x: number, y: number, z: number) => number, lo: [number, number, number], hi: [number, number, number], step: number): { positions: Float32Array; normals: Float32Array; indices: Uint32Array } {
  const n = lo.map((v, i) => Math.ceil((hi[i]! - v) / step) + 1) as [number, number, number];
  const at = (i: number, j: number, k: number): number => (k * n[1] + j) * n[0] + i;
  const d = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) d[at(i, j, k)] = f(lo[0] + i * step, lo[1] + j * step, lo[2] + k * step);
  const id = new Int32Array(d.length).fill(-1);
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (let k = 0; k + 1 < n[2]; k++) {
    for (let j = 0; j + 1 < n[1]; j++) {
      for (let i = 0; i + 1 < n[0]; i++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) if (d[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]! < 0) mask |= 1 << c;
        if (mask === 0 || mask === 255) continue;
        const s = [0, 0, 0];
        let count = 0;
        for (let a = 0; a < 8; a++) {
          for (const bit of [1, 2, 4]) {
            if (a & bit) continue;
            const b = a | bit;
            const da = d[at(i + (a & 1), j + ((a >> 1) & 1), k + (a >> 2))]!;
            const db = d[at(i + (b & 1), j + ((b >> 1) & 1), k + (b >> 2))]!;
            if (da < 0 === db < 0) continue;
            const t = da / (da - db);
            s[0] = s[0]! + (a & 1) + (bit === 1 ? t : 0);
            s[1] = s[1]! + ((a >> 1) & 1) + (bit === 2 ? t : 0);
            s[2] = s[2]! + (a >> 2) + (bit === 4 ? t : 0);
            count++;
          }
        }
        const p = [lo[0] + (i + s[0]! / count) * step, lo[1] + (j + s[1]! / count) * step, lo[2] + (k + s[2]! / count) * step] as [number, number, number];
        id[at(i, j, k)] = positions.length / 3;
        positions.push(...p);
        const e = step * 0.6;
        const g = [f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]), f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]), f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)];
        const l = Math.hypot(...g) || 1;
        normals.push(g[0]! / l, g[1]! / l, g[2]! / l);
      }
    }
  }
  const quad = (a: number, b: number, c: number, e: number, flip: boolean): void => {
    if (a < 0 || b < 0 || c < 0 || e < 0) return;
    indices.push(...(flip ? [a, c, b, a, e, c] : [a, b, c, a, c, e]));
  };
  for (let k = 1; k + 1 < n[2]; k++) {
    for (let j = 1; j + 1 < n[1]; j++) {
      for (let i = 1; i + 1 < n[0]; i++) {
        const here = d[at(i, j, k)]! < 0;
        if (here !== d[at(i + 1, j, k)]! < 0) quad(id[at(i, j - 1, k - 1)]!, id[at(i, j, k - 1)]!, id[at(i, j, k)]!, id[at(i, j - 1, k)]!, !here);
        if (here !== d[at(i, j + 1, k)]! < 0) quad(id[at(i - 1, j, k - 1)]!, id[at(i - 1, j, k)]!, id[at(i, j, k)]!, id[at(i, j, k - 1)]!, !here);
        if (here !== d[at(i, j, k + 1)]! < 0) quad(id[at(i - 1, j - 1, k)]!, id[at(i, j - 1, k)]!, id[at(i, j, k)]!, id[at(i - 1, j, k)]!, !here);
      }
    }
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices) };
}
