// Finding depth by comparing photographs.
//
// A point of the scene falls on some pixel of one picture. If you knew how far
// off it is, you could say where it falls in the next. So try: for each of many
// distances, is what lies there in the neighbouring pictures the same as here?
// The distance at which it agrees best is the true one, mostly. This is a
// plane sweep (Collins, 1996), and photogrammetry programs still begin so.

import { BACKGROUND, type Camera, onto, type Photo, through } from "./scene.ts";

/** What stereo makes of one photograph: a distance ahead for every pixel (0: none it is sure of), and how sure (0 to 1). */
export interface Depths {
  camera: Camera;
  z: Float32Array<ArrayBuffer>;
  sure: Float32Array<ArrayBuffer>;
}
export const STEPS = 56;
export const NEAR = 2.0;
export const FAR = 5.1;
/** Distances are tried evenly in 1/z: so a step is about the same shift in the picture near and far. */
export const layer = (k: number): number => 1 / (1 / NEAR + ((1 / FAR - 1 / NEAR) * k) / (STEPS - 1));
const HALF = 2; // the patch compared: 5 by 5 pixels

const grey = (p: Photo): Float32Array => Float32Array.from({ length: p.rgb.length / 3 }, (_, i) => 0.35 * p.rgb[3 * i]! + 0.5 * p.rgb[3 * i + 1]! + 0.15 * p.rgb[3 * i + 2]!);

/** The `n` photographs taken from nearest by, but not from the very same place. */
export function neighbours(photos: Photo[], i: number, n: number): number[] {
  const a = photos[i]!.camera.at;
  return photos
    .map((p, j) => [Math.hypot(p.camera.at[0] - a[0], p.camera.at[1] - a[1], p.camera.at[2] - a[2]), j] as const)
    .filter(([d, j]) => j !== i && d > 0.2)
    .sort((x, y) => x[0] - y[0])
    .slice(0, n)
    .map(([, j]) => j);
}
/** Sums over every 5 by 5 patch, first along the rows, then down the columns. */
function patches(a: Float32Array, w: number, h: number, out: Float32Array, tmp: Float32Array): void {
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = 0; x < HALF; x++) s += a[y * w + x]!;
    for (let x = 0; x < w; x++) {
      if (x + HALF < w) s += a[y * w + x + HALF]!;
      if (x - HALF - 1 >= 0) s -= a[y * w + x - HALF - 1]!;
      tmp[y * w + x] = s;
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = 0; y < HALF; y++) s += tmp[y * w + x]!;
    for (let y = 0; y < h; y++) {
      if (y + HALF < h) s += tmp[(y + HALF) * w + x]!;
      if (y - HALF - 1 >= 0) s -= tmp[(y - HALF - 1) * w + x]!;
      out[y * w + x] = s;
    }
  }
}
/**
 * Depths of one photograph, against four from nearest by. Patches are compared by
 * how their light and dark run (normalised cross-correlation), so that a
 * picture taken a little darker does no harm.
 */
export function sweep(photos: Photo[], index: number): Depths {
  const work = sweeping(photos, index);
  for (;;) {
    const r = work.next();
    if (r.done) return r.value;
  }
}
/** The same in small pieces, so that a sketch can go on drawing meanwhile. */
export function* sweeping(photos: Photo[], index: number): Generator<void, Depths> {
  const ref = photos[index]!;
  const { camera: c } = ref;
  const [w, h] = [c.w, c.h];
  const n = w * h;
  const others = neighbours(photos, index, 4);
  const a = grey(ref);
  const make = (): Float32Array<ArrayBuffer> => new Float32Array(n);
  const [tmp, sumA, sumAA, b, prod, sumB, sumBB, sumAB, ones, count] = [make(), make(), make(), make(), make(), make(), make(), make(), make(), make()];
  patches(a, w, h, sumA, tmp);
  for (let i = 0; i < n; i++) prod[i] = a[i]! * a[i]!;
  patches(prod, w, h, sumAA, tmp);
  ones.fill(1);
  patches(ones, w, h, count, tmp);
  const scores = Array.from({ length: STEPS }, make);
  const pictures = others.map((j) => ({ g: grey(photos[j]!), c: photos[j]!.camera }));
  const each = pictures.map(() => 0);
  const all = pictures.map(() => scores.map(make));
  for (const [m, { g, c: o }] of pictures.entries()) {
    // Along a ray of this picture a pixel of the other moves on a straight line: both ends are linear in z.
    const base = onto(o, c.at);
    const p0 = [(base[0] - o.w / 2) * base[2], (base[1] - o.h / 2) * base[2], base[2]] as const;
    const dirs = new Float32Array(n * 3);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        // The ray's step for each unit ahead, seen from the other camera.
        const u = (x + 0.5 - w / 2) / c.focal;
        const v = (y + 0.5 - h / 2) / c.focal;
        const d = [0, 1, 2].map((k) => c.ahead[k]! + u * c.right[k]! + v * c.down[k]!);
        const at = (q: readonly number[]): number => d[0]! * q[0]! + d[1]! * q[1]! + d[2]! * q[2]!;
        dirs.set([o.focal * at(o.right), o.focal * at(o.down), at(o.ahead)], (y * w + x) * 3);
      }
    }
    for (let k = 0; k < STEPS; k++) {
      const z = layer(k);
      for (let i = 0; i < n; i++) {
        const q = p0[2] + z * dirs[3 * i + 2]!;
        const sx = (p0[0] + z * dirs[3 * i]!) / q + o.w / 2 - 0.5;
        const sy = (p0[1] + z * dirs[3 * i + 1]!) / q + o.h / 2 - 0.5;
        const x0 = Math.floor(sx);
        const y0 = Math.floor(sy);
        if (x0 < 0 || y0 < 0 || x0 + 1 >= o.w || y0 + 1 >= o.h) {
          b[i] = -1;
          continue;
        }
        const [fx, fy] = [sx - x0, sy - y0];
        const j = y0 * o.w + x0;
        b[i] = (g[j]! * (1 - fx) + g[j + 1]! * fx) * (1 - fy) + (g[j + o.w]! * (1 - fx) + g[j + o.w + 1]! * fx) * fy;
      }
      patches(b, w, h, sumB, tmp);
      for (let i = 0; i < n; i++) prod[i] = b[i]! * b[i]!;
      patches(prod, w, h, sumBB, tmp);
      for (let i = 0; i < n; i++) prod[i] = a[i]! * b[i]!;
      patches(prod, w, h, sumAB, tmp);
      const s = all[m]![k]!;
      for (let i = 0; i < n; i++) {
        const q = 1 / count[i]!;
        const va = sumAA[i]! - sumA[i]! * sumA[i]! * q;
        const vb = sumBB[i]! - sumB[i]! * sumB[i]! * q;
        // A patch all of one shade agrees with anything: that says nothing.
        s[i] = b[i]! < 0 || va < 0.004 || vb < 0.004 ? 0 : (sumAB[i]! - sumA[i]! * sumB[i]! * q) / Math.sqrt(va * vb);
      }
      yield;
    }
  }
  const z = make();
  const sure = make();
  const total = new Float32Array(STEPS);
  for (let i = 0; i < n; i++) {
    let best = -1;
    for (let k = 0; k < STEPS; k++) {
      // The better two of the four: from one side the place may be hidden.
      for (let m = 0; m < each.length; m++) each[m] = all[m]![k]![i]!;
      each.sort((p, q) => q - p);
      total[k] = 0.5 * (each[0]! + each[1]!);
      if (best < 0 || total[k]! > total[best]!) best = k;
    }
    // Between two steps: the top of a parabola through three.
    if (best <= 0 || best >= STEPS - 1) continue;
    const [l, m, r] = [total[best - 1]!, total[best]!, total[best + 1]!];
    const bend = l - 2 * m + r;
    z[i] = layer(best + (bend < -1e-6 ? Math.max(-0.5, Math.min(0.5, (0.5 * (l - r)) / bend)) : 0));
    sure[i] = m;
  }
  return { camera: c, z, sure };
}
export interface Cloud {
  /** Places, colours (0 to 1), and which way each surface faces, three numbers each. */
  at: Float32Array<ArrayBuffer>;
  rgb: Float32Array<ArrayBuffer>;
  facing: Float32Array<ArrayBuffer>;
  /** How large a pixel is out there. */
  size: Float32Array<ArrayBuffer>;
  count: number;
}
/**
 * Keeps what other photographs confirm: a point counts if in at least `votes`
 * of the pictures near by, stereo found a surface at the same place. Returns the
 * depths with everything else struck out, and all that has the colour of the
 * backdrop: round every outline stereo gives some of it the depth of what is before it.
 */
export function confirm(depths: Depths[], photos: Photo[], index: number, votes: number, least = 0.72): Depths {
  const d = depths[index]!;
  const c = d.camera;
  const others = neighbours(photos, index, 6);
  const z = new Float32Array(d.z.length);
  for (let i = 0; i < z.length; i++) {
    if (d.z[i]! <= 0 || d.sure[i]! < least) continue;
    const { rgb } = photos[index]!;
    if (Math.abs(rgb[3 * i]! - BACKGROUND[0]) + Math.abs(rgb[3 * i + 1]! - BACKGROUND[1]) + Math.abs(rgb[3 * i + 2]! - BACKGROUND[2]) < 0.12) continue;
    const p = lift(c, i % c.w, Math.floor(i / c.w), d.z[i]!);
    let yes = 0;
    for (const j of others) {
      const o = depths[j]!;
      const [x, y, far] = onto(o.camera, p);
      const [xi, yi] = [Math.floor(x), Math.floor(y)];
      if (xi < 0 || yi < 0 || xi >= o.camera.w || yi >= o.camera.h) continue;
      const q = yi * o.camera.w + xi;
      if (o.z[q]! > 0 && o.sure[q]! > 0.5 && Math.abs(o.z[q]! - far) < 0.022 * far) yes++;
    }
    if (yes >= votes) z[i] = d.z[i]!;
  }
  return { camera: c, z, sure: d.sure };
}
/** The place seen by a pixel at so much ahead. */
export function lift(c: Camera, x: number, y: number, z: number): [number, number, number] {
  const u = ((x + 0.5 - c.w / 2) / c.focal) * z;
  const v = ((y + 0.5 - c.h / 2) / c.focal) * z;
  return [c.at[0] + c.ahead[0] * z + c.right[0] * u + c.down[0] * v, c.at[1] + c.ahead[1] * z + c.right[1] * u + c.down[1] * v, c.at[2] + c.ahead[2] * z + c.right[2] * u + c.down[2] * v];
}
/** All confirmed depths as one cloud, one point to a cell of `cell`: the average of those in it. */
export function gather(kept: Depths[], photos: Photo[], cell: number): Cloud {
  const cells = new Map<number, number[]>();
  kept.forEach((d, k) => {
    const { camera: c, z } = d;
    const { rgb } = photos[k]!;
    for (let y = 1; y < c.h - 1; y++) {
      for (let x = 1; x < c.w - 1; x++) {
        const i = y * c.w + x;
        if (z[i]! <= 0) continue;
        const p = lift(c, x, y, z[i]!);
        const key = (Math.floor(p[0] / cell) + 512) * 1048576 + (Math.floor(p[1] / cell) + 512) * 1024 + Math.floor(p[2] / cell) + 512;
        // Which way it faces, from its neighbours; failing them, towards the camera.
        let f = through(c, x, y).map((v) => -v);
        if (z[i + 1]! > 0 && z[i + c.w]! > 0 && Math.abs(z[i + 1]! - z[i]!) < 0.08 && Math.abs(z[i + c.w]! - z[i]!) < 0.08) {
          const a = lift(c, x + 1, y, z[i + 1]!).map((v, q) => v - p[q]!);
          const b = lift(c, x, y + 1, z[i + c.w]!).map((v, q) => v - p[q]!);
          const m = [a[2]! * b[1]! - a[1]! * b[2]!, a[0]! * b[2]! - a[2]! * b[0]!, a[1]! * b[0]! - a[0]! * b[1]!];
          const l = Math.hypot(...m);
          if (l > 1e-12) f = m.map((v) => v / l);
        }
        let s = cells.get(key);
        if (!s) cells.set(key, (s = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
        const add = [...p, rgb[3 * i]!, rgb[3 * i + 1]!, rgb[3 * i + 2]!, ...f, z[i]! / c.focal, 1];
        for (let q = 0; q < 11; q++) s[q]! += add[q]!;
      }
    }
  });
  const count = cells.size;
  const out: Cloud = { at: new Float32Array(3 * count), rgb: new Float32Array(3 * count), facing: new Float32Array(3 * count), size: new Float32Array(count), count };
  let i = 0;
  for (const s of cells.values()) {
    const n = s[10]!;
    const l = Math.hypot(s[6]!, s[7]!, s[8]!) || 1;
    for (let q = 0; q < 3; q++) {
      out.at[3 * i + q] = s[q]! / n;
      out.rgb[3 * i + q] = s[3 + q]! / n;
      out.facing[3 * i + q] = s[6 + q]! / l;
    }
    out.size[i++] = s[9]! / n;
  }
  return out;
}
