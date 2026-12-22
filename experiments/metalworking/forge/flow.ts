// Hot metal that flows, by the material point method (Sulsky, Chen and
// Schreyer, 1994; in the "moving least squares" form of Hu and others, 2018).
//
// The metal is a few thousand points that carry its mass, speed, stress and
// heat. Each step they hand their momentum to a grid, the tools have their
// say there (nothing moves into a tool, and what slides along one rubs), and
// the points take their new speeds back from it. The grid is wiped clean
// every step, so it can never tangle however far the metal is squashed.
//
// Lengths are in cells and the stiffness and density of cold metal are 1, so
// sound goes about one cell a step. The hammer goes a hundred times slower
// than sound, as real ones do, though metal is made much softer against its
// own stiffness than it is, a liberty forging programs take too, to get by with
// thousands of steps and not millions.

import { clamp } from "../shared/kit.ts";
import { type Metal, strong } from "../shared/metal.ts";

export const NX = 112;
export const NY = 60;
/** Length of a step, and a cell's real size (m). */
export const DT = 0.32;
export const CELL = 0.0025;
const BULK = 0.83;
const SHEAR = 0.385;
/** Yield stress of the cold metal. */
export const COLD = 0.03;
const HARDEN = 0.012;

/** A tool: how far a place is from its face (negative inside), which way is out, and how it moves. */
export interface Tool {
  near(x: number, y: number): [number, number, number];
  vx: number;
  vy: number;
  /** Turning about a point (radians a step's time), for rolls. */
  spin?: number;
  cx?: number;
  cy?: number;
  /** Rubbing: 0 none, 1 or more hardly slides. */
  rub: number;
  /** Push of the metal on it, summed over the last `run` (force in cells² of stiffness). */
  push: [number, number];
}

export class Metalwork {
  count = 0;
  readonly metal: Metal;
  x: Float64Array;
  y: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  private a: Float64Array; // how the speed changes across a point: ∂vx/∂x, ∂vx/∂y, ∂vy/∂x, ∂vy/∂y
  private b: Float64Array;
  private c: Float64Array;
  private d: Float64Array;
  /** Volume over the first volume; stress without its pressure; temperature (°C); how much it has flowed. */
  size: Float64Array;
  sxx: Float64Array;
  syy: Float64Array;
  sxy: Float64Array;
  hot: Float64Array;
  worked: Float64Array;
  /** Where each point was at the start: the grid printed on the metal. */
  x0: Float32Array;
  y0: Float32Array;
  private mass = new Float64Array(NX * NY);
  private mx = new Float64Array(NX * NY);
  private my = new Float64Array(NX * NY);
  tools: Tool[] = [];
  gravity = 1.2e-5;
  /** Mass of a point: four fill a cell. */
  private readonly each = 0.25;

  constructor(metal: Metal, most = 6000) {
    this.metal = metal;
    const make = (): Float64Array => new Float64Array(most);
    this.x = make();
    this.y = make();
    this.vx = make();
    this.vy = make();
    this.a = make();
    this.b = make();
    this.c = make();
    this.d = make();
    this.size = make().fill(1);
    this.sxx = make();
    this.syy = make();
    this.sxy = make();
    this.hot = make();
    this.worked = make();
    this.x0 = new Float32Array(most);
    this.y0 = new Float32Array(most);
  }
  /** A block of metal between two corners, at a temperature. */
  block(x0: number, y0: number, x1: number, y1: number, temperature: number): void {
    for (let y = y0 + 0.25; y < y1; y += 0.5) {
      for (let x = x0 + 0.25; x < x1; x += 0.5) {
        if (this.count >= this.x.length) return;
        const p = this.count++;
        this.x[p] = this.x0[p] = x;
        this.y[p] = this.y0[p] = y;
        this.hot[p] = temperature;
      }
    }
  }

  step(): void {
    const { mass, mx, my, x, y, vx, vy, a, b, c, d, size, sxx, syy, sxy, hot, worked } = this;
    mass.fill(0);
    mx.fill(0);
    my.fill(0);
    const m = this.each;
    const n = this.count;
    for (let p = 0; p < n; p++) {
      const bx = Math.floor(x[p]! - 0.5);
      const by = Math.floor(y[p]! - 0.5);
      const fx = x[p]! - bx;
      const fy = y[p]! - by;
      // Quadratic splines: a point speaks to the nine nodes round it.
      const wx0 = 0.5 * (1.5 - fx) ** 2;
      const wx1 = 0.75 - (fx - 1) ** 2;
      const wx2 = 0.5 * (fx - 0.5) ** 2;
      const wy0 = 0.5 * (1.5 - fy) ** 2;
      const wy1 = 0.75 - (fy - 1) ** 2;
      const wy2 = 0.5 * (fy - 0.5) ** 2;
      const press = BULK * (size[p]! - 1); // positive when stretched
      const k = -DT * 4 * m * size[p]!;
      const A = k * (sxx[p]! + press) + m * a[p]!;
      const B = k * sxy[p]! + m * b[p]!;
      const C = k * sxy[p]! + m * c[p]!;
      const D = k * (syy[p]! + press) + m * d[p]!;
      const px = m * vx[p]!;
      const py = m * vy[p]!;
      for (let j = 0; j < 3; j++) {
        const wy = j === 0 ? wy0 : j === 1 ? wy1 : wy2;
        const dy = j - fy;
        const row = (by + j) * NX + bx;
        for (let i = 0; i < 3; i++) {
          const w = wy * (i === 0 ? wx0 : i === 1 ? wx1 : wx2);
          const dx = i - fx;
          const at = row + i;
          mass[at]! += w * m;
          mx[at]! += w * (px + A * dx + B * dy);
          my[at]! += w * (py + C * dx + D * dy);
        }
      }
    }
    // On the grid: momentum becomes speed, weight is added, and the tools are asked.
    const g = this.gravity * DT;
    for (let j = 0; j < NY; j++) {
      for (let i = 0; i < NX; i++) {
        const at = j * NX + i;
        const w = mass[at]!;
        if (w < 1e-9) continue;
        let u = mx[at]! / w;
        let v = my[at]! / w - g;
        for (const t of this.tools) {
          const [near, ox, oy] = t.near(i, j);
          if (near > 0) continue;
          const tu = t.vx - (t.spin ?? 0) * (j - (t.cy ?? 0));
          const tv = t.vy + (t.spin ?? 0) * (i - (t.cx ?? 0));
          let ru = u - tu;
          let rv = v - tv;
          const into = ru * ox + rv * oy;
          if (into >= 0) continue;
          ru -= into * ox;
          rv -= into * oy;
          // Rubbing takes off as much sliding as the push allows (Coulomb).
          const slide = Math.hypot(ru, rv);
          const keep = slide > 1e-12 ? Math.max(0, 1 + (t.rub * into) / slide) : 0;
          ru *= keep;
          rv *= keep;
          t.push[0] += (w * (u - tu - ru)) / DT;
          t.push[1] += (w * (v - tv - rv)) / DT;
          u = tu + ru;
          v = tv + rv;
        }
        if (i < 2 || i > NX - 3) u = 0;
        if (j < 2 || j > NY - 3) v = 0;
        mx[at] = u;
        my[at] = v;
      }
    }
    // Back to the points: their speed, how it changes across them, and what that does to their stress.
    const melts = this.metal.melts;
    const warm = (0.9 * this.metal.yield) / (this.metal.density * this.metal.heat * COLD);
    for (let p = 0; p < n; p++) {
      const bx = Math.floor(x[p]! - 0.5);
      const by = Math.floor(y[p]! - 0.5);
      const fx = x[p]! - bx;
      const fy = y[p]! - by;
      const wx0 = 0.5 * (1.5 - fx) ** 2;
      const wx1 = 0.75 - (fx - 1) ** 2;
      const wx2 = 0.5 * (fx - 0.5) ** 2;
      const wy0 = 0.5 * (1.5 - fy) ** 2;
      const wy1 = 0.75 - (fy - 1) ** 2;
      const wy2 = 0.5 * (fy - 0.5) ** 2;
      let u = 0;
      let v = 0;
      let A = 0;
      let B = 0;
      let C = 0;
      let D = 0;
      for (let j = 0; j < 3; j++) {
        const wy = j === 0 ? wy0 : j === 1 ? wy1 : wy2;
        const dy = j - fy;
        const row = (by + j) * NX + bx;
        for (let i = 0; i < 3; i++) {
          const w = wy * (i === 0 ? wx0 : i === 1 ? wx1 : wx2);
          const dx = i - fx;
          const gu = w * mx[row + i]!;
          const gv = w * my[row + i]!;
          u += gu;
          v += gv;
          A += gu * dx;
          B += gu * dy;
          C += gv * dx;
          D += gv * dy;
        }
      }
      vx[p] = u;
      vy[p] = v;
      a[p] = A *= 4;
      b[p] = B *= 4;
      c[p] = C *= 4;
      d[p] = D *= 4;
      x[p] = clamp(x[p]! + u * DT, 2, NX - 3);
      y[p] = clamp(y[p]! + v * DT, 2, NY - 3);
      const grow = (A + D) * DT;
      let s = size[p]! * (1 + grow);
      const T = hot[p]!;
      if (T > melts && s > 1) s = 1; // a liquid comes apart, it is not stretched
      size[p] = clamp(s, 0.6, 1.4);
      // Elastic, turned with the metal (Jaumann)…
      const turn = 0.5 * (B - C) * DT;
      const third = grow / 3;
      const ox = sxx[p]!;
      const oy = syy[p]!;
      const oz = sxy[p]!;
      let nx = ox + 2 * SHEAR * (A * DT - third) + 2 * turn * oz;
      let ny = oy + 2 * SHEAR * (D * DT - third) - 2 * turn * oz;
      let nz = oz + SHEAR * (B + C) * DT + turn * (oy - ox);
      // …and brought back to what the metal can bear at this heat (von Mises).
      const share = strong(T, this.metal);
      const bears = share * (COLD + HARDEN * Math.min(worked[p]!, 2));
      const q = Math.sqrt(1.5 * (nx * nx + ny * ny + (nx + ny) ** 2 + 2 * nz * nz));
      if (q > bears) {
        const flow = (q - bears) / (3 * SHEAR);
        const k = bears / q;
        nx *= k;
        ny *= k;
        nz *= k;
        if (T < melts) {
          worked[p]! += flow;
          hot[p]! += warm * bears * flow;
        }
      }
      sxx[p] = nx;
      syy[p] = ny;
      sxy[p] = nz;
    }
  }
  run(steps: number, move?: (step: number) => void): void {
    for (const t of this.tools) t.push = [0, 0];
    for (let i = 0; i < steps; i++) {
      this.step();
      for (const t of this.tools) if (t.cx !== undefined) (t.cx += t.vx * DT), (t.cy! += t.vy * DT);
      move?.(i);
    }
    for (const t of this.tools) t.push = [t.push[0] / steps, t.push[1] / steps];
  }

  /** Turns the piece a quarter round, as with tongs, and sets it down where it stood. */
  turnOver(): void {
    let [cx, low, side] = [0, Infinity, Infinity];
    for (let p = 0; p < this.count; p++) {
      cx += this.x[p]! / this.count;
      low = Math.min(low, this.y[p]!);
      side = Math.min(side, this.x[p]!);
    }
    let cy = 0;
    for (let p = 0; p < this.count; p++) cy += this.y[p]! / this.count;
    const lowest = cx - side; // what was the left edge is now underneath
    for (let p = 0; p < this.count; p++) {
      const [x, y] = [this.x[p]!, this.y[p]!];
      this.x[p] = clamp(cx - (y - cy), 3, NX - 4);
      this.y[p] = clamp(low + lowest + (x - cx), 3, NY - 4);
      const s = this.sxx[p]!;
      this.sxx[p] = this.syy[p]!;
      this.syy[p] = s;
      this.sxy[p] = -this.sxy[p]!;
      this.vx[p] = this.vy[p] = this.a[p] = this.b[p] = this.c[p] = this.d[p] = 0;
    }
  }

  private warmth = new Float64Array(NX * NY);
  private after = new Float64Array(NX * NY);
  /**
   * Heat for `dt` seconds: through the metal, out of its faces, into the
   * tools, and in from a torch (°C a second at its middle). It is spread on
   * the grid, and each point takes the change there, not the grid's own
   * smoothed temperature.
   */
  heat(dt: number, torch: { x: number; y: number; rate: number } | null): void {
    const { mass, warmth, after } = this;
    mass.fill(0);
    warmth.fill(0);
    const each = (p: number, use: (at: number, w: number) => void): void => {
      const bx = Math.floor(this.x[p]! - 0.5);
      const by = Math.floor(this.y[p]! - 0.5);
      const fx = this.x[p]! - bx;
      const fy = this.y[p]! - by;
      const wx = [0.5 * (1.5 - fx) ** 2, 0.75 - (fx - 1) ** 2, 0.5 * (fx - 0.5) ** 2];
      const wy = [0.5 * (1.5 - fy) ** 2, 0.75 - (fy - 1) ** 2, 0.5 * (fy - 0.5) ** 2];
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) use((by + j) * NX + bx + i, wx[i]! * wy[j]!);
    };
    for (let p = 0; p < this.count; p++) {
      const t = this.hot[p]!;
      each(p, (at, w) => {
        mass[at]! += w * this.each;
        warmth[at]! += w * this.each * t;
      });
    }
    const spread = this.metal.conducts / (this.metal.density * this.metal.heat) / CELL ** 2;
    const lose = 1 / (this.metal.density * this.metal.heat * CELL);
    const parts = Math.max(1, Math.ceil((spread * dt) / 0.2));
    const h = dt / parts;
    for (let i = 0; i < warmth.length; i++) warmth[i] = mass[i]! > 1e-6 ? warmth[i]! / mass[i]! : 20;
    const before = warmth.slice();
    for (let part = 0; part < parts; part++) {
      after.set(warmth);
      for (let j = 1; j < NY - 1; j++) {
        for (let i = 1; i < NX - 1; i++) {
          const at = j * NX + i;
          if (mass[at]! < 0.02) continue;
          const t = warmth[at]!;
          let sum = 0;
          for (const o of [-1, 1, -NX, NX]) {
            const other = mass[at + o]!;
            if (other >= 0.02) sum += Math.min(1, other) * (warmth[at + o]! - t);
          }
          // Bare faces glow their heat away; tools drink it.
          const bare = clamp(1 - mass[at]!, 0, 1);
          const k = t + 273;
          let out = bare * (25 * (t - 20) + 0.8 * 5.67e-8 * (k ** 4 - 293 ** 4)) * 2;
          for (const tool of this.tools) if (tool.near(i, j)[0] < 0.5) out += 6000 * (t - 150) * (t > 150 ? 1 : 0);
          let gain = 0;
          if (torch) gain = torch.rate * Math.exp(-((i - torch.x) ** 2 + (j - torch.y) ** 2) / 12);
          after[at] = clamp(t + h * (spread * sum - out * lose + gain), 20, this.metal.melts + 250);
        }
      }
      warmth.set(after);
    }
    for (let p = 0; p < this.count; p++) {
      let change = 0;
      each(p, (at, w) => {
        change += w * (warmth[at]! - before[at]!);
      });
      this.hot[p] = Math.max(20, this.hot[p]! + change);
    }
  }
}

// ---------------------------------------------------------------- shapes of tools

export const floor = (y: number): Tool["near"] => (_x, py) => [py - y, 0, 1];
export const roof = (y: () => number): Tool["near"] => (_x, py) => [y() - py, 0, -1];
export const roll = (at: () => [number, number], r: number): Tool["near"] => (x, y) => {
  const [cx, cy] = at();
  const dx = x - cx;
  const dy = y - cy;
  const l = Math.hypot(dx, dy) || 1;
  return [l - r, dx / l, dy / l];
};
/** A box with rounded corners. */
export const block = (at: () => [number, number, number, number], round: number): Tool["near"] => (x, y) => {
  const [x0, y0, x1, y1] = at();
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const qx = Math.abs(x - cx) - (x1 - x0) / 2 + round;
  const qy = Math.abs(y - cy) - (y1 - y0) / 2 + round;
  const sx = Math.sign(x - cx) || 1;
  const sy = Math.sign(y - cy) || 1;
  if (qx > 0 && qy > 0) {
    const l = Math.hypot(qx, qy);
    return [l - round, (sx * qx) / l, (sy * qy) / l];
  }
  return qx > qy ? [qx - round, sx, 0] : [qy - round, 0, sy];
};
/** A tool whose face is a height over each place: below it (a bottom die) or above it (a top one). */
export const profile = (height: (x: number) => number, top: boolean): Tool["near"] => (x, y) => {
  const h = height(x);
  const slope = height(x + 0.5) - height(x - 0.5);
  const l = Math.hypot(1, slope);
  return top ? [(h - y) / l, slope / l, -1 / l] : [(y - h) / l, -slope / l, 1 / l];
};
