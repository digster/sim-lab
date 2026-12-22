// A school of fish, by zones (Couzin, Krause, James, Ruxton and Franks, 2002).
// Round each fish lie three rings. Anyone in the innermost is too close: turn
// away. Those in the next are matched, heading for heading. Those further out,
// as far as it can see, are drawn towards. Nothing else.
//
// What the school does depends on how wide the middle ring is: a loose ball
// of fish going nowhere, a mill turning round an empty middle, or a school
// that swims off as one. And it depends on what it was doing before.

import { gaussian, random } from "../shared/kit.ts";

export interface Zones {
  /** Radius of the innermost ring, and widths of the next two (body lengths). */
  apart: number;
  along: number;
  together: number;
  /** Blind behind (degrees), fastest turn (degrees a second), and how unsteady they are (radians). */
  blind: number;
  turn: number;
  noise: number;
  speed: number;
}
export class School {
  readonly n: number;
  x: Float32Array;
  y: Float32Array;
  dir: Float32Array;
  /** A turn being made, smoothed, for the bend of the body. */
  bend: Float32Array;
  time = 0;
  /** Something they flee: a place, and how far they see it. */
  shark: { x: number; y: number; r: number } | null = null;
  private rand: () => number;
  constructor(n: number, seed = 1) {
    this.n = n;
    this.rand = random(seed);
    const r = 0.9 * Math.sqrt(n);
    this.x = Float32Array.from({ length: n }, () => r * 0.5 * gaussian(this.rand));
    this.y = Float32Array.from({ length: n }, () => r * 0.5 * gaussian(this.rand));
    this.dir = Float32Array.from({ length: n }, () => this.rand() * 6.2832);
    this.bend = new Float32Array(n);
  }
  step(dt: number, z: Zones): void {
    this.time += dt;
    const { n, x, y, dir, rand } = this;
    const inner = z.apart ** 2;
    const middle = (z.apart + z.along) ** 2;
    const outer = (z.apart + z.along + z.together) ** 2;
    const seen = Math.cos(Math.PI - ((z.blind / 2) * Math.PI) / 180);
    const most = ((z.turn * Math.PI) / 180) * dt;
    const c = Float32Array.from(dir, Math.cos);
    const s = Float32Array.from(dir, Math.sin);
    const to = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let [rx, ry, ox, oy, ax, ay] = [0, 0, 0, 0, 0, 0];
      let near = 0;
      let also = 0;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const dx = x[j]! - x[i]!;
        const dy = y[j]! - y[i]!;
        const d2 = dx * dx + dy * dy;
        if (d2 > outer) continue;
        const d = Math.sqrt(d2) || 1e-6;
        if (d2 < inner) {
          rx -= dx / d;
          ry -= dy / d;
          near++;
          continue;
        }
        // Behind it is a blind corner.
        if ((dx * c[i]! + dy * s[i]!) / d < seen) continue;
        if (d2 < middle) {
          ox += c[j]!;
          oy += s[j]!;
        } else {
          ax += dx / d;
          ay += dy / d;
        }
        also++;
      }
      let gx: number;
      let gy: number;
      if (near) [gx, gy] = [rx, ry];
      else if (also) {
        // Matching and nearing count the same, if there is anyone to match and to near.
        const lo = Math.hypot(ox, oy);
        const la = Math.hypot(ax, ay);
        gx = (lo ? ox / lo : 0) + (la ? ax / la : 0);
        gy = (lo ? oy / lo : 0) + (la ? ay / la : 0);
      } else [gx, gy] = [c[i]!, s[i]!];
      if (this.shark) {
        const dx = x[i]! - this.shark.x;
        const dy = y[i]! - this.shark.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < this.shark.r) {
          const w = 5 * (1 - d / this.shark.r);
          const l = Math.hypot(gx, gy) || 1;
          gx = gx / l + (dx / d) * w;
          gy = gy / l + (dy / d) * w;
        }
      }
      let want = Math.atan2(gy, gx) - dir[i]!;
      want = Math.atan2(Math.sin(want), Math.cos(want)) + z.noise * gaussian(rand) * Math.sqrt(dt / 0.1);
      to[i] = Math.max(-most, Math.min(most, want));
    }
    for (let i = 0; i < n; i++) {
      dir[i]! += to[i]!;
      this.bend[i]! += (to[i]! / dt - this.bend[i]!) * Math.min(1, dt * 6);
      const quick = this.shark && Math.hypot(x[i]! - this.shark.x, y[i]! - this.shark.y) < this.shark.r ? 1.7 : 1;
      x[i]! += z.speed * quick * Math.cos(dir[i]!) * dt;
      y[i]! += z.speed * quick * Math.sin(dir[i]!) * dt;
    }
  }
  middle(): [number, number] {
    let [a, b] = [0, 0];
    for (let i = 0; i < this.n; i++) {
      a += this.x[i]! / this.n;
      b += this.y[i]! / this.n;
    }
    return [a, b];
  }
  /** How much they swim one way (0…1), and how much they go round one middle (0…1). */
  order(): { one: number; round: number } {
    const [mx, my] = this.middle();
    let [cx, cy, spin] = [0, 0, 0];
    for (let i = 0; i < this.n; i++) {
      const [c, s] = [Math.cos(this.dir[i]!), Math.sin(this.dir[i]!)];
      cx += c;
      cy += s;
      const dx = this.x[i]! - mx;
      const dy = this.y[i]! - my;
      const d = Math.hypot(dx, dy) || 1;
      spin += (dx * s - dy * c) / d;
    }
    return { one: Math.hypot(cx, cy) / this.n, round: Math.abs(spin) / this.n };
  }
}
