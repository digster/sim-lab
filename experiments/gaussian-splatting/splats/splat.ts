// 3D Gaussian Splatting (Kerbl, Kopanas, Leimkühler and Drettakis, 2023), small
// enough to train here: a scene as a few thousand soft blobs. Drawing them is
// sorting and blending. Training them is running the drawing backwards: for
// every pixel that came out wrong, which blob, moved or stretched or tinted
// how, would have made it better? All gradients are worked out by hand below.

import { gaussian, random } from "../shared/kit.ts";
import { BACKGROUND, type Camera, type Photo } from "../shared/scene.ts";

/**
 * What describes a blob, one after the other: its place (3), the logarithms of
 * its three half axes (3), its turn as a quaternion (4), how solid it is, before
 * squashing to 0..1 (1), its colour (3), and how the colour changes with the side
 * it is seen from, along x, y and z for each of red, green and blue (9).
 */
export const PER = 23;
const [SCALE, TURN, SOLID, COLOUR, SIDES] = [3, 6, 10, 11, 14];
/** Every blob is blurred by a bit of a pixel, or thin ones would slip between pixels. */
const BLUR = 0.12;
const squash = (x: number): number => 1 / (1 + Math.exp(-x));
export const unsquash = (y: number): number => Math.log(y / (1 - y));

/** What drawing works out for each blob in view, and learning uses again: see `project`. */
const KEPT = 28;

export class Splats {
  /** Blobs in use, and how many there may be. */
  count = 0;
  readonly most: number;
  /** PER numbers for each. */
  readonly p: Float32Array<ArrayBuffer>;
  private readonly m: Float32Array<ArrayBuffer>;
  private readonly v: Float32Array<ArrayBuffer>;
  private readonly g: Float32Array<ArrayBuffer>;
  /** How far, in pixels, each has wanted to move, and how often it was in view: where it is much, there is too little. */
  private readonly restless: Float32Array<ArrayBuffer>;
  private readonly seen: Float32Array<ArrayBuffer>;
  private readonly kept: Float64Array<ArrayBuffer>;
  private readonly depth: Float32Array<ArrayBuffer>;
  private order: Uint32Array<ArrayBuffer>;
  private readonly rand: () => number;
  steps = 0;
  born = 0;
  died = 0;
  /** Colours by direction or not. */
  sided = true;
  /** Beyond this many half axes (squared) a blob is cut off. What that leaves out, the gradients leave out too. */
  cut = 9;

  constructor(most: number, seed: number) {
    this.most = most;
    this.p = new Float32Array(most * PER);
    this.m = new Float32Array(most * PER);
    this.v = new Float32Array(most * PER);
    this.g = new Float32Array(most * PER);
    this.restless = new Float32Array(most);
    this.seen = new Float32Array(most);
    this.kept = new Float64Array(most * KEPT);
    this.depth = new Float32Array(most);
    this.order = new Uint32Array(most);
    this.rand = random(seed);
  }
  add(at: ArrayLike<number>, i: number, size: number, rgb: ArrayLike<number>, solid = 0.4): void {
    if (this.count >= this.most) return;
    const k = this.count++ * PER;
    const s = Math.log(size);
    this.p.set([at[i]!, at[i + 1]!, at[i + 2]!, s, s, s, 1, 0, 0, 0, unsquash(solid), rgb[i]!, rgb[i + 1]!, rgb[i + 2]!, 0, 0, 0, 0, 0, 0, 0, 0, 0], k);
    this.m.fill(0, k, k + PER);
    this.v.fill(0, k, k + PER);
  }

  /** Draws the scene for a camera: colours into `rgb`, and what of the background still shows into `left`. Returns how many blobs were in view. */
  render(c: Camera, rgb: Float32Array, left: Float32Array): number {
    left.fill(1);
    rgb.fill(0);
    const n = this.project(c);
    const { kept, order, cut } = this;
    for (let q = 0; q < n; q++) {
      const k = order[q]! * KEPT;
      const u = kept[k]!;
      const v = kept[k + 1]!;
      const pa = kept[k + 2]!;
      const pb = kept[k + 3]!;
      const pc = kept[k + 4]!;
      const solid = kept[k + 5]!;
      const r = kept[k + 6]!;
      const g = kept[k + 7]!;
      const b = kept[k + 8]!;
      const x0 = kept[k + 9]!;
      const x1 = kept[k + 10]!;
      const y0 = kept[k + 11]!;
      const y1 = kept[k + 12]!;
      for (let y = y0; y <= y1; y++) {
        const dy = y + 0.5 - v;
        for (let x = x0; x <= x1; x++) {
          const dx = x + 0.5 - u;
          const e = pa * dx * dx + 2 * pb * dx * dy + pc * dy * dy;
          if (e > cut) continue;
          const i = y * c.w + x;
          const a = solid * Math.exp(-0.5 * e);
          const t = left[i]! * a;
          rgb[3 * i]! += r * t;
          rgb[3 * i + 1]! += g * t;
          rgb[3 * i + 2]! += b * t;
          left[i]! -= t;
        }
      }
    }
    for (let i = 0; i < left.length; i++) for (let q = 0; q < 3; q++) rgb[3 * i + q]! += left[i]! * BACKGROUND[q]!;
    return n;
  }

  /**
   * For the graphics card: every blob in view as an ellipse in the picture, the
   * furthest first. Eleven numbers each: middle, depth, how solid; two half axes; colour.
   */
  ellipses(c: Camera, out: Float32Array): number {
    const n = this.project(c);
    const { kept, order, depth } = this;
    for (let q = 0; q < n; q++) {
      const i = order[n - 1 - q]!;
      const k = i * KEPT;
      let [a, b, d] = [BLUR, 0, BLUR];
      for (let w = 0; w < 3; w++) {
        const x = kept[k + 13 + w]!;
        const y = kept[k + 16 + w]!;
        a += x * x;
        b += x * y;
        d += y * y;
      }
      // The ellipse's own directions, and how long it is along each.
      const half = 0.5 * (a + d);
      const r = Math.sqrt(0.25 * (a - d) * (a - d) + b * b);
      const l0 = Math.sqrt(half + r);
      const l1 = Math.sqrt(Math.max(half - r, 1e-6));
      const t = 0.5 * Math.atan2(2 * b, a - d);
      const co = Math.cos(t);
      const si = Math.sin(t);
      out.set([kept[k]!, kept[k + 1]!, depth[i]!, kept[k + 5]!, co * l0, si * l0, -si * l1, co * l1, kept[k + 6]!, kept[k + 7]!, kept[k + 8]!], q * 11);
    }
    return n;
  }

  /** Works out for every blob where and how it falls in the picture, and sorts them, nearest first. */
  private project(c: Camera): number {
    const { p, kept, depth, cut } = this;
    const f = c.focal;
    let n = 0;
    for (let i = 0; i < this.count; i++) {
      const o = i * PER;
      const wx = p[o]! - c.at[0];
      const wy = p[o + 1]! - c.at[1];
      const wz = p[o + 2]! - c.at[2];
      const z = wx * c.ahead[0] + wy * c.ahead[1] + wz * c.ahead[2];
      if (z < 0.2) continue;
      const x = wx * c.right[0] + wy * c.right[1] + wz * c.right[2];
      const y = wx * c.down[0] + wy * c.down[1] + wz * c.down[2];
      const k = i * KEPT;
      const u = (f * x) / z + c.w / 2;
      const v = (f * y) / z + c.h / 2;
      // Its axes in the world: a turn's three columns, each as long as its half axis.
      const l = 1 / Math.sqrt(p[o + 6]! ** 2 + p[o + 7]! ** 2 + p[o + 8]! ** 2 + p[o + 9]! ** 2);
      const a = p[o + 6]! * l;
      const b = p[o + 7]! * l;
      const d = p[o + 8]! * l;
      const e = p[o + 9]! * l;
      const s0 = Math.exp(p[o + 3]!);
      const s1 = Math.exp(p[o + 4]!);
      const s2 = Math.exp(p[o + 5]!);
      const m = [
        (1 - 2 * (d * d + e * e)) * s0, 2 * (b * d - a * e) * s1, 2 * (b * e + a * d) * s2,
        2 * (b * d + a * e) * s0, (1 - 2 * (b * b + e * e)) * s1, 2 * (d * e - a * b) * s2,
        2 * (b * e - a * d) * s0, 2 * (d * e + a * b) * s1, (1 - 2 * (b * b + d * d)) * s2,
      ] as const;
      // The same axes in the picture. Far from the middle a blob is seen askew: the third row has a share.
      let [caa, cab, cbb] = [BLUR, 0, BLUR];
      for (let q = 0; q < 3; q++) {
        const bx = c.right[0] * m[q]! + c.right[1] * m[3 + q]! + c.right[2] * m[6 + q]!;
        const by = c.down[0] * m[q]! + c.down[1] * m[3 + q]! + c.down[2] * m[6 + q]!;
        const bz = c.ahead[0] * m[q]! + c.ahead[1] * m[3 + q]! + c.ahead[2] * m[6 + q]!;
        const ax = (f / z) * (bx - (x / z) * bz);
        const ay = (f / z) * (by - (y / z) * bz);
        caa += ax * ax;
        cab += ax * ay;
        cbb += ay * ay;
        kept[k + 13 + q] = ax;
        kept[k + 16 + q] = ay;
        kept[k + 19 + q] = bx;
        kept[k + 22 + q] = by;
        kept[k + 25 + q] = bz;
      }
      const rx = Math.sqrt(cut * caa);
      const ry = Math.sqrt(cut * cbb);
      const x0 = Math.max(0, Math.ceil(u - rx - 0.5));
      const x1 = Math.min(c.w - 1, Math.floor(u + rx - 0.5));
      const y0 = Math.max(0, Math.ceil(v - ry - 0.5));
      const y1 = Math.min(c.h - 1, Math.floor(v + ry - 0.5));
      if (x0 > x1 || y0 > y1) continue;
      const det = 1 / (caa * cbb - cab * cab);
      kept[k] = u;
      kept[k + 1] = v;
      kept[k + 2] = cbb * det;
      kept[k + 3] = -cab * det;
      kept[k + 4] = caa * det;
      kept[k + 5] = Math.min(squash(p[o + SOLID]!), 0.99);
      const far = 1 / Math.sqrt(wx * wx + wy * wy + wz * wz);
      for (let q = 0; q < 3; q++) kept[k + 6 + q] = Math.max(0, p[o + COLOUR + q]! + (this.sided ? far * (p[o + SIDES + 3 * q]! * wx + p[o + SIDES + 3 * q + 1]! * wy + p[o + SIDES + 3 * q + 2]! * wz) : 0));
      kept[k + 9] = x0;
      kept[k + 10] = x1;
      kept[k + 11] = y0;
      kept[k + 12] = y1;
      depth[i] = z;
      this.order[n++] = i;
    }
    this.order.subarray(0, n).sort((a, b) => depth[a]! - depth[b]!);
    return n;
  }

  /**
   * The gradient of the picture's error with respect to every number of every
   * blob, into `g`. Returns the mean error. After `render` into the same `rgb` and `left`.
   */
  private backwards(photo: Photo, n: number, rgb: Float32Array, left: Float32Array, wrong: Float32Array, behind: Float32Array): number {
    const { camera: c } = photo;
    const { kept, order, g, p, cut } = this;
    const pixels = left.length;
    let loss = 0;
    // The error is the difference itself (rounded near 0), not its square: a few bad pixels then do not rule all.
    for (let i = 0; i < pixels; i++) {
      let s = 0;
      for (let q = 0; q < 3; q++) {
        const d = rgb[3 * i + q]! - photo.rgb[3 * i + q]!;
        const r = Math.sqrt(d * d + 1e-3);
        loss += r;
        wrong[3 * i + q] = d / r / pixels;
        s += wrong[3 * i + q]! * left[i]! * BACKGROUND[q]!;
      }
      // What everything behind the blob at hand adds to the pixel, weighed by how wrong each colour is.
      behind[i] = s;
    }
    const f = c.focal;
    for (let at = n - 1; at >= 0; at--) {
      const i = order[at]!;
      const k = i * KEPT;
      const u = kept[k]!;
      const v = kept[k + 1]!;
      const pa = kept[k + 2]!;
      const pb = kept[k + 3]!;
      const pc = kept[k + 4]!;
      const solid = kept[k + 5]!;
      const r = kept[k + 6]!;
      const gr = kept[k + 7]!;
      const b = kept[k + 8]!;
      const x0 = kept[k + 9]!;
      const x1 = kept[k + 10]!;
      const y0 = kept[k + 11]!;
      const y1 = kept[k + 12]!;
      let [dSolid, dr, dg, db, du, dv, daa, dab, dbb] = [0, 0, 0, 0, 0, 0, 0, 0, 0];
      for (let y = y0; y <= y1; y++) {
        const dy = y + 0.5 - v;
        for (let x = x0; x <= x1; x++) {
          const dx = x + 0.5 - u;
          const e = pa * dx * dx + 2 * pb * dx * dy + pc * dy * dy;
          if (e > cut) continue;
          const j = y * c.w + x;
          const shape = Math.exp(-0.5 * e);
          const a = solid * shape;
          // From back to front, the light that got past this blob tells what reached it.
          const t = left[j]! / (1 - a);
          left[j] = t;
          const w0 = wrong[3 * j]!;
          const w1 = wrong[3 * j + 1]!;
          const w2 = wrong[3 * j + 2]!;
          const own = w0 * r + w1 * gr + w2 * b;
          // More of this blob: more of its colour, less of all that lies behind.
          const da = t * own - behind[j]! / (1 - a);
          behind[j]! += own * a * t;
          dSolid += da * shape;
          const ta = t * a;
          dr += w0 * ta;
          dg += w1 * ta;
          db += w2 * ta;
          const px = pa * dx + pb * dy;
          const py = pb * dx + pc * dy;
          const s = da * a;
          du += s * px;
          dv += s * py;
          daa += 0.5 * s * px * px;
          dab += 0.5 * s * px * py;
          dbb += 0.5 * s * py * py;
        }
      }
      const o = i * PER;
      this.restless[i]! += Math.hypot(du, dv) * pixels;
      this.seen[i]!++;
      g[o + SOLID] = dSolid * solid * (1 - solid);
      const z = this.depth[i]!;
      const wx = p[o]! - c.at[0];
      const wy = p[o + 1]! - c.at[1];
      const wz = p[o + 2]! - c.at[2];
      const far = 1 / Math.sqrt(wx * wx + wy * wy + wz * wz);
      const tint = [r > 0 ? dr : Math.min(dr, 0), gr > 0 ? dg : Math.min(dg, 0), b > 0 ? db : Math.min(db, 0)];
      for (let q = 0; q < 3; q++) {
        g[o + COLOUR + q] = tint[q]!;
        g[o + SIDES + 3 * q] = tint[q]! * wx * far;
        g[o + SIDES + 3 * q + 1] = tint[q]! * wy * far;
        g[o + SIDES + 3 * q + 2] = tint[q]! * wz * far;
      }
      // From the shape in the picture back to the axes in the world, and to the place.
      const x = ((u - c.w / 2) * z) / f;
      const y = ((v - c.h / 2) * z) / f;
      let gx = (f / z) * du;
      let gy = (f / z) * dv;
      let gz = (-f / (z * z)) * (x * du + y * dv);
      const dm = [0, 0, 0, 0, 0, 0, 0, 0, 0];
      for (let q = 0; q < 3; q++) {
        const ax = kept[k + 13 + q]!;
        const ay = kept[k + 16 + q]!;
        const bx = kept[k + 19 + q]!;
        const by = kept[k + 22 + q]!;
        const bz = kept[k + 25 + q]!;
        const ga = 2 * (daa * ax + dab * ay);
        const gb = 2 * (dab * ax + dbb * ay);
        gx -= (f / (z * z)) * bz * ga;
        gy -= (f / (z * z)) * bz * gb;
        gz += ga * ((-f / (z * z)) * bx + ((2 * f * x) / (z * z * z)) * bz) + gb * ((-f / (z * z)) * by + ((2 * f * y) / (z * z * z)) * bz);
        const hx = (f / z) * ga;
        const hy = (f / z) * gb;
        const hz = (-f / (z * z)) * (x * ga + y * gb);
        for (let w = 0; w < 3; w++) dm[3 * w + q] = c.right[w]! * hx + c.down[w]! * hy + c.ahead[w]! * hz;
      }
      for (let w = 0; w < 3; w++) g[o + w] = c.right[w]! * gx + c.down[w]! * gy + c.ahead[w]! * gz;
      const l = Math.sqrt(p[o + 6]! ** 2 + p[o + 7]! ** 2 + p[o + 8]! ** 2 + p[o + 9]! ** 2);
      const qa = p[o + 6]! / l;
      const qb = p[o + 7]! / l;
      const qc = p[o + 8]! / l;
      const qd = p[o + 9]! / l;
      const s = [Math.exp(p[o + 3]!), Math.exp(p[o + 4]!), Math.exp(p[o + 5]!)];
      const turn = [1 - 2 * (qc * qc + qd * qd), 2 * (qb * qc - qa * qd), 2 * (qb * qd + qa * qc), 2 * (qb * qc + qa * qd), 1 - 2 * (qb * qb + qd * qd), 2 * (qc * qd - qa * qb), 2 * (qb * qd - qa * qc), 2 * (qc * qd + qa * qb), 1 - 2 * (qb * qb + qc * qc)];
      const e = [0, 0, 0, 0, 0, 0, 0, 0, 0];
      for (let q = 0; q < 3; q++) {
        let d = 0;
        for (let w = 0; w < 3; w++) {
          e[3 * w + q] = dm[3 * w + q]! * s[q]!;
          d += e[3 * w + q]! * turn[3 * w + q]!;
        }
        g[o + SCALE + q] = d;
      }
      const ta = 2 * (-qd * e[1]! + qc * e[2]! + qd * e[3]! - qb * e[5]! - qc * e[6]! + qb * e[7]!);
      const tb = 2 * (qc * e[1]! + qd * e[2]! + qc * e[3]! - 2 * qb * e[4]! - qa * e[5]! + qd * e[6]! + qa * e[7]! - 2 * qb * e[8]!);
      const tc = 2 * (-2 * qc * e[0]! + qb * e[1]! + qa * e[2]! + qb * e[3]! + qd * e[5]! - qa * e[6]! + qd * e[7]! - 2 * qc * e[8]!);
      const td = 2 * (-2 * qd * e[0]! - qa * e[1]! + qb * e[2]! + qa * e[3]! - 2 * qd * e[4]! + qc * e[5]! + qb * e[6]! + qc * e[7]!);
      // A quaternion's length does not matter, so neither does what would change it.
      const along = ta * qa + tb * qb + tc * qc + td * qd;
      g[o + TURN] = (ta - along * qa) / l;
      g[o + TURN + 1] = (tb - along * qb) / l;
      g[o + TURN + 2] = (tc - along * qc) / l;
      g[o + TURN + 3] = (td - along * qd) / l;
    }
    return loss / pixels / 3;
  }

  /** Room for the gradient's working, kept from step to step. */
  private room: { rgb: Float32Array; left: Float32Array; wrong: Float32Array; behind: Float32Array } | null = null;
  /** The gradient for one photograph (for the tests, which compare it with small steps). */
  gradient(photo: Photo): { loss: number; g: Float32Array } {
    const n = photo.camera.w * photo.camera.h;
    if (!this.room || this.room.left.length !== n) this.room = { rgb: new Float32Array(3 * n), left: new Float32Array(n), wrong: new Float32Array(3 * n), behind: new Float32Array(n) };
    const { rgb, left, wrong, behind } = this.room;
    this.g.fill(0, 0, this.count * PER);
    const inView = this.render(photo.camera, rgb, left);
    return { loss: this.backwards(photo, inView, rgb, left, wrong, behind), g: this.g };
  }
  /** One step of learning from one photograph (Adam, with a pace for every kind of number). */
  learn(photo: Photo, pace = 1): number {
    const { loss, g } = this.gradient(photo);
    const { p, m, v } = this;
    this.steps++;
    // Places are settled more and more finely.
    const place = 0.0022 * Math.max(0.08, Math.exp(-this.steps / 900)) * pace;
    const rates = [place, place, place, 0.013, 0.013, 0.013, 0.007, 0.007, 0.007, 0.007, 0.05, 0.013, 0.013, 0.013, 0.0035, 0.0035, 0.0035, 0.0035, 0.0035, 0.0035, 0.0035, 0.0035, 0.0035];
    const [b1, b2] = [0.9, 0.99];
    for (let i = 0; i < this.count; i++) {
      const o = i * PER;
      for (let q = 0; q < PER; q++) {
        const d = g[o + q]!;
        const mm = (m[o + q] = b1 * m[o + q]! + (1 - b1) * d);
        const vv = (v[o + q] = b2 * v[o + q]! + (1 - b2) * d * d);
        p[o + q]! -= (rates[q]! * pace * mm) / (Math.sqrt(vv) + 1e-10);
      }
    }
    return loss;
  }
  /**
   * Where blobs have been pulled this way and that, two are needed: small ones are
   * doubled, large ones split. Those nobody can see any more go.
   */
  tend(threshold: number): void {
    const { p, m, v, rand } = this;
    let kept = 0;
    for (let i = 0; i < this.count; i++) {
      const o = i * PER;
      const large = Math.max(p[o + 3]!, p[o + 4]!, p[o + 5]!);
      const gone = squash(p[o + SOLID]!) < 0.02 || large > Math.log(0.5) || !Number.isFinite(p[o]!);
      if (gone) {
        this.died++;
        continue;
      }
      if (kept !== i) {
        const to = kept * PER;
        p.copyWithin(to, o, o + PER);
        m.copyWithin(to, o, o + PER);
        v.copyWithin(to, o, o + PER);
        this.restless[kept] = this.restless[i]!;
        this.seen[kept] = this.seen[i]!;
      }
      kept++;
    }
    this.count = kept;
    for (let i = 0; i < kept && this.count < this.most; i++) {
      if (this.seen[i]! < 1 || this.restless[i]! / this.seen[i]! < threshold) continue;
      const o = i * PER;
      const to = this.count++ * PER;
      this.born++;
      p.copyWithin(to, o, o + PER);
      m.fill(0, to, to + PER);
      v.fill(0, to, to + PER);
      const s = [Math.exp(p[o + 3]!), Math.exp(p[o + 4]!), Math.exp(p[o + 5]!)];
      if (Math.max(...s) > 0.03) for (const q of [0, 1, 2]) {
        // Split: both smaller, and set apart by chance within the old one.
        p[o + SCALE + q]! -= Math.log(1.6);
        p[to + SCALE + q]! -= Math.log(1.6);
        const d = gaussian(rand) * Math.min(s[q]!, 0.1) * 0.7;
        p[o + q]! += d;
        p[to + q]! -= d;
      } else for (const q of [0, 1, 2]) p[to + q]! += gaussian(rand) * s[q]! * 0.6;
    }
    this.restless.fill(0, 0, this.count);
    this.seen.fill(0, 0, this.count);
  }
}
