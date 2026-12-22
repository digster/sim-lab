// Showing a `Fabric` in 3D: its mesh with a woven pattern, the things it falls
// on, and picking it up with the pointer.

import { clamp, type Rgb } from "./kit.ts";
import type { Capsule, Fabric } from "./fabric.ts";
import { box, cylinder, rod, sphere, type V3, View3 } from "./view3.ts";

export const hex = (h: string): Rgb => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 1.3) as Rgb;
/** Patterns, by the place on the flat cloth (metres). */
export const PATTERNS: Record<string, (x: number, y: number) => Rgb> = {
  Checks: (x, y) => (((Math.floor(x / 0.1) + Math.floor(y / 0.1)) & 1) === 0 ? hex("#e8e2d4") : hex("#c2543f")),
  Stripes: (x) => (Math.floor(x / 0.06) % 3 === 0 ? hex("#2f5f98") : hex("#e9ecef")),
  Tartan: (x, y) => {
    const a = (((x % 0.24) + 0.24) % 0.24) / 0.24;
    const b = (((y % 0.24) + 0.24) % 0.24) / 0.24;
    const k = (a < 0.42 ? 1 : 0) + (b < 0.42 ? 1 : 0);
    if (Math.abs(a - 0.71) < 0.05 || Math.abs(b - 0.71) < 0.05) return hex("#e3c35b");
    return k === 2 ? hex("#7e1f2b") : k === 1 ? hex("#a53a3c") : hex("#24503f");
  },
  Plain: () => hex("#cfc6b4"),
};
export class Show {
  readonly view: View3;
  private normals = new Float32Array(0);
  private colours = new Float32Array(0);
  private painted = -1;
  private data = new Float32Array(16 * 64);
  constructor(lab: Lab, target: V3, distance: number, pitch = 18, yaw = 28) {
    this.view = new View3(lab, { target, distance, yaw, pitch, fov: 40 });
    this.view.mesh("rod", cylinder());
    this.view.mesh("ball", sphere(32));
    this.view.mesh("box", box([-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]));
    this.view.reach = 2.4;
    this.view.skyLow = [0.16, 0.18, 0.23];
    this.view.skyHigh = [0.1, 0.115, 0.15];
  }
  /** Uploads the cloth as it lies now. `strained`: colour it by how much it is stretched instead, red at this share. */
  cloth(f: Fabric, pattern: string, strained = 0): void {
    const n = 3 * f.most;
    if (this.normals.length !== n) {
      this.normals = new Float32Array(n);
      this.colours = new Float32Array(n);
      this.painted = -1;
    }
    f.normals(this.normals);
    if (strained > 0) {
      this.painted = -1;
      this.colours.fill(0);
      const worst = new Float32Array(f.count);
      for (let e = 0; e < f.length.length; e++) {
        const s = Math.max(0, f.strain(e)) / strained;
        for (const p of [f.edges[2 * e]!, f.edges[2 * e + 1]!]) worst[p] = Math.max(worst[p]!, s);
      }
      worst.forEach((s, p) => {
        const t = clamp(s, 0, 1);
        this.colours.set([0.18 + 0.75 * t, 0.42 - 0.3 * t + 0.35 * t * (1 - t), 0.62 * (1 - t) + 0.08], 3 * p);
      });
    } else if (this.painted !== f.count) {
      this.painted = f.count;
      const paint = PATTERNS[pattern] ?? PATTERNS.Plain!;
      for (let p = 0; p < f.count; p++) this.colours.set(paint(f.flat[2 * p]!, f.flat[2 * p + 1]!), 3 * p);
    }
    this.view.mesh("cloth", { positions: f.x.subarray(0, 3 * f.count), normals: this.normals.subarray(0, 3 * f.count), colours: this.colours.subarray(0, 3 * f.count), indices: new Uint32Array(f.triangles) });
  }
  repaint(): void {
    this.painted = -1;
  }
  /** Capsules as rods with round ends. */
  bodies(capsules: readonly Capsule[], colour: Rgb | ((i: number) => Rgb), gloss = 0.25): void {
    if (this.data.length < 48 * capsules.length) this.data = new Float32Array(48 * capsules.length);
    let rods = 0;
    capsules.forEach((c, i) => {
      if (Math.hypot(c.a[0] - c.b[0], c.a[1] - c.b[1], c.a[2] - c.b[2]) < 1e-6) return;
      rod(this.data, rods++, c.a, c.b, c.r, typeof colour === "function" ? colour(i) : colour);
    });
    this.view.instances("rod", this.data, rods, { gloss });
    const balls = new Float32Array(32 * capsules.length);
    let n = 0;
    capsules.forEach((c, i) => {
      const k = typeof colour === "function" ? colour(i) : colour;
      for (const e of [c.a, c.b]) balls.set([c.r, 0, 0, e[0], 0, c.r, 0, e[1], 0, 0, c.r, e[2], ...k, 1], 16 * n++);
    });
    this.view.instances("ball", balls, n, { gloss });
  }
}
/** Taking hold of the cloth with the pointer: the corner nearest the ray follows it, at the same distance from the eye. */
export class Hand {
  corner = -1;
  private far = 0;
  private was = 0;
  private to: V3 = [0, 0, 0];
  /** Where the ray meets the cloth, if it does: the corner and how far off. */
  static under(f: Fabric, from: V3, dir: V3, within: number): { corner: number; far: number } {
    let best = { corner: -1, far: Infinity };
    let least = within;
    for (let p = 0; p < f.count; p++) {
      const d = [f.x[3 * p]! - from[0], f.x[3 * p + 1]! - from[1], f.x[3 * p + 2]! - from[2]] as const;
      const t = d[0] * dir[0] + d[1] * dir[1] + d[2] * dir[2];
      const off = Math.hypot(d[0] - t * dir[0], d[1] - t * dir[1], d[2] - t * dir[2]);
      // Nearest to the ray, and of those at about the same place the one in front.
      if (off + 0.02 * t < least + (best.corner < 0 ? 0.02 * t : 0)) {
        least = off + 0.02 * t;
        best = { corner: p, far: t };
      }
    }
    return best;
  }
  take(f: Fabric, from: V3, dir: V3): boolean {
    const { corner, far } = Hand.under(f, from, dir, 0.12);
    if (corner < 0) return false;
    this.corner = corner;
    this.far = far;
    this.was = f.held[corner]!;
    f.held[corner] = 1;
    f.w[corner] = 0;
    this.move(from, dir);
    return true;
  }
  move(from: V3, dir: V3): void {
    this.to = [from[0] + dir[0] * this.far, from[1] + dir[1] * this.far, from[2] + dir[2] * this.far];
  }
  /** Brings the held corner nearer to where the pointer is; to be called within a step. */
  carry(f: Fabric, share: number): void {
    if (this.corner < 0) return;
    for (let q = 0; q < 3; q++) {
      const i = 3 * this.corner + q;
      f.x[i]! += Math.max(-0.02, Math.min(0.02, (this.to[q]! - f.x[i]!) * share));
    }
  }
  drop(f: Fabric): void {
    if (this.corner < 0) return;
    f.held[this.corner] = this.was;
    this.corner = -1;
    f.link();
  }
}
