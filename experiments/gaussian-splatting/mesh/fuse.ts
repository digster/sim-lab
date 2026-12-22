// One surface from many depth pictures (Curless and Levoy, 1996). Lay a grid
// over the scene. For each picture, every place of the grid asks: how far am I
// in front of the surface that camera saw, or behind it? The answers are
// averaged. Where the average changes sign is the surface; the errors of single
// pictures, one too near, one too far, mostly cancel.

import { type Camera, onto, type Photo } from "../shared/scene.ts";
import type { Depths } from "../shared/stereo.ts";

export interface Mesh {
  at: Float32Array<ArrayBuffer>;
  rgb: Float32Array<ArrayBuffer>;
  corners: Uint32Array<ArrayBuffer>;
}
const LOW = [-1.32, -0.26, -1.32] as const;
const HIGH = [1.32, 1.6, 1.32] as const;

export class Volume {
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly cell: number;
  /** Distance to the surface, 1 being `band` in front of it; how much that is worth; colour. */
  readonly far: Float32Array<ArrayBuffer>;
  readonly worth: Float32Array<ArrayBuffer>;
  readonly rgb: Float32Array<ArrayBuffer>;
  private readonly tinted: Float32Array<ArrayBuffer>;
  /** How near the surface answers are believed. */
  readonly band: number;
  constructor(across: number, band: number) {
    this.cell = (HIGH[0] - LOW[0]) / (across - 1);
    this.nx = this.nz = across;
    this.ny = Math.round((HIGH[1] - LOW[1]) / this.cell) + 1;
    this.band = band;
    const n = this.nx * this.ny * this.nz;
    this.far = new Float32Array(n);
    this.worth = new Float32Array(n);
    this.tinted = new Float32Array(n);
    this.rgb = new Float32Array(3 * n);
  }
  add(d: Depths, photo: Photo): void {
    const c: Camera = d.camera;
    const { nx, ny, nz, cell, far, worth, rgb, tinted, band } = this;
    const p = [0, 0, 0];
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      p[0] = LOW[0] + i * cell;
      p[1] = LOW[1] + j * cell;
      p[2] = LOW[2] + k * cell;
      const [x, y, z] = onto(c, p);
      const [xi, yi] = [Math.floor(x), Math.floor(y)];
      if (z < 0.1 || xi < 0 || yi < 0 || xi >= c.w || yi >= c.h) continue;
      const q = yi * c.w + xi;
      const s = d.z[q]!;
      if (s <= 0) continue;
      const e = (s - z) / band;
      // Well behind the surface this camera saw nothing: it has no say.
      if (e < -1) continue;
      const n = (k * ny + j) * nx + i;
      const w = d.sure[q]! ** 2;
      const v = Math.min(1, e);
      far[n] = (far[n]! * worth[n]! + v * w) / (worth[n]! + w);
      worth[n]! += w;
      if (Math.abs(e) < 1) {
        const t = w * (1 - Math.abs(e));
        const all = (tinted[n]! += t);
        for (let u = 0; u < 3; u++) rgb[3 * n + u]! += ((photo.rgb[3 * q + u]! - rgb[3 * n + u]!) * t) / all;
      }
    }
  }
  /**
   * The surface as triangles (surface nets, Gibson 1998): a corner in every cell the
   * surface passes through, at the mean of where it crosses the cell's edges, and
   * four neighbouring corners joined round every edge it crosses.
   */
  surface(least: number): Mesh {
    const { nx, ny, nz, cell, far, worth, rgb, tinted } = this;
    const at: number[] = [];
    const tint: number[] = [];
    const corners: number[] = [];
    const index = new Int32Array(nx * ny * nz).fill(-1);
    const step = [1, nx, nx * ny] as const;
    const good = (n: number): boolean => worth[n]! >= least;
    for (let k = 0; k + 1 < nz; k++) for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) {
      const n = (k * ny + j) * nx + i;
      let below = 0;
      let known = true;
      for (let c = 0; c < 8 && known; c++) {
        const m = n + (c & 1) + ((c >> 1) & 1) * nx + (c >> 2) * nx * ny;
        known = good(m);
        if (far[m]! < 0) below++;
      }
      if (!known || below === 0 || below === 8) continue;
      let [x, y, z, r, g, b, w, crossings] = [0, 0, 0, 0, 0, 0, 0, 0];
      for (let c = 0; c < 8; c++) for (let axis = 0; axis < 3; axis++) {
        if ((c >> axis) & 1) continue;
        const m = n + (c & 1) + ((c >> 1) & 1) * nx + (c >> 2) * nx * ny;
        const o = m + step[axis]!;
        if (far[m]! < 0 === far[o]! < 0) continue;
        const t = far[m]! / (far[m]! - far[o]!);
        x += (c & 1) + (axis === 0 ? t : 0);
        y += ((c >> 1) & 1) + (axis === 1 ? t : 0);
        z += (c >> 2) + (axis === 2 ? t : 0);
        crossings++;
        for (const [e, share] of [[m, 1 - t], [o, t]] as const) {
          const v = share * Math.min(tinted[e]!, 1) + 1e-6;
          r += rgb[3 * e]! * v;
          g += rgb[3 * e + 1]! * v;
          b += rgb[3 * e + 2]! * v;
          w += v;
        }
      }
      index[n] = at.length / 3;
      at.push(LOW[0] + (i + x / crossings) * cell, LOW[1] + (j + y / crossings) * cell, LOW[2] + (k + z / crossings) * cell);
      tint.push(r / w, g / w, b / w);
    }
    for (let k = 1; k + 1 < nz; k++) for (let j = 1; j + 1 < ny; j++) for (let i = 1; i + 1 < nx; i++) {
      const n = (k * ny + j) * nx + i;
      for (let axis = 0; axis < 3; axis++) {
        const o = n + step[axis]!;
        if (far[n]! < 0 === far[o]! < 0 || !good(n) || !good(o)) continue;
        const [u, v] = [step[(axis + 1) % 3]!, step[(axis + 2) % 3]!];
        const [a, b, c, d] = [index[n - u - v]!, index[n - v]!, index[n]!, index[n - u]!];
        if (a < 0 || b < 0 || c < 0 || d < 0) continue;
        if (far[n]! < 0) corners.push(a, b, c, a, c, d);
        else corners.push(a, c, b, a, d, c);
      }
    }
    return { at: Float32Array.from(at), rgb: Float32Array.from(tint), corners: Uint32Array.from(corners) };
  }
}
