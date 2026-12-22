// Points and triangles into a small picture, on the processor: to judge the
// cloud and the mesh as the others are judged, against photographs kept back.

import { BACKGROUND, type Camera, onto } from "./scene.ts";

/** A picture with a depth to every pixel, at twice the size of the camera's, so that edges come out as soft as a photograph's. */
export class Raster {
  readonly c: Camera;
  readonly rgb: Float32Array<ArrayBuffer>;
  readonly z: Float32Array<ArrayBuffer>;
  constructor(c: Camera) {
    this.c = { ...c, w: 2 * c.w, h: 2 * c.h, focal: 2 * c.focal };
    this.rgb = new Float32Array(this.c.w * this.c.h * 3);
    this.z = new Float32Array(this.c.w * this.c.h).fill(Infinity);
    for (let i = 0; i < this.z.length; i++) this.rgb.set(BACKGROUND, 3 * i);
  }
  points(at: Float32Array, colour: Float32Array, size: Float32Array, count: number, times: number): void {
    const { c, rgb, z } = this;
    for (let i = 0; i < count; i++) {
      const [x, y, far] = onto(c, at, 3 * i);
      if (far < 0.1) continue;
      const r = Math.max(0.5, (size[i]! * times * c.focal) / far);
      for (let q = Math.max(0, Math.ceil(y - r - 0.5)); q <= Math.min(c.h - 1, y + r - 0.5); q++) for (let p = Math.max(0, Math.ceil(x - r - 0.5)); p <= Math.min(c.w - 1, x + r - 0.5); p++) {
        if ((p + 0.5 - x) ** 2 + (q + 0.5 - y) ** 2 > r * r) continue;
        const k = q * c.w + p;
        if (far >= z[k]!) continue;
        z[k] = far;
        for (let e = 0; e < 3; e++) rgb[3 * k + e] = colour[3 * i + e]!;
      }
    }
  }
  triangles(at: Float32Array, colour: Float32Array, corners: Uint32Array): void {
    const { c, rgb, z } = this;
    for (let t = 0; t + 2 < corners.length; t += 3) {
      const [i, j, k] = [corners[t]!, corners[t + 1]!, corners[t + 2]!];
      const [ax, ay, az] = onto(c, at, 3 * i);
      const [bx, by, bz] = onto(c, at, 3 * j);
      const [dx, dy, dz] = onto(c, at, 3 * k);
      if (az < 0.1 || bz < 0.1 || dz < 0.1) continue;
      const area = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
      if (Math.abs(area) < 1e-9) continue;
      for (let q = Math.max(0, Math.ceil(Math.min(ay, by, dy) - 0.5)); q <= Math.min(c.h - 1, Math.max(ay, by, dy) - 0.5); q++) for (let p = Math.max(0, Math.ceil(Math.min(ax, bx, dx) - 0.5)); p <= Math.min(c.w - 1, Math.max(ax, bx, dx) - 0.5); p++) {
        const u = ((p + 0.5 - ax) * (dy - ay) - (q + 0.5 - ay) * (dx - ax)) / area;
        const v = ((bx - ax) * (q + 0.5 - ay) - (by - ay) * (p + 0.5 - ax)) / area;
        if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
        const far = az + u * (bz - az) + v * (dz - az);
        const e = q * c.w + p;
        if (far >= z[e]!) continue;
        z[e] = far;
        for (let w = 0; w < 3; w++) rgb[3 * e + w] = colour[3 * i + w]! * (1 - u - v) + colour[3 * j + w]! * u + colour[3 * k + w]! * v;
      }
    }
  }
  /** Four pixels averaged into one. */
  shrink(out: Float32Array): void {
    const { c, rgb } = this;
    const [w, h] = [c.w / 2, c.h / 2];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let e = 0; e < 3; e++) {
      const k = 3 * (2 * y * c.w + 2 * x) + e;
      out[3 * (y * w + x) + e] = 0.25 * (rgb[k]! + rgb[k + 3]! + rgb[k + 3 * c.w]! + rgb[k + 3 * c.w + 3]!);
    }
  }
}
