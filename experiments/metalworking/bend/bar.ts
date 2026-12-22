// A bar held in a vice and bent by its free end: slender, so that all that
// happens at a place along it is a curvature, but looked at in layers across
// its thickness. The outside of a bend is stretched and the inside squeezed,
// in proportion to the distance from the middle; each layer answers like a
// little tensile test, springy up to its yield stress and flowing beyond it.
//
// Let go, and every place unbends until its layers' stresses balance. They do
// not go to zero: the outer layers, stretched for good, are now squeezed by
// the core, which wants to be straight. That is springback, and what is
// locked in is residual stress.

import { clamp } from "../shared/kit.ts";
import { type Metal, stiff, strong } from "../shared/metal.ts";

/** Pieces along the bar, and layers from its middle to its face (the other half mirrors them). */
export const ALONG = 56;
export const LAYERS = 14;

export class Bar {
  readonly length: number;
  readonly thick: number;
  readonly wide: number;
  readonly metal: Metal;
  readonly step: number;
  /** Curvature of each piece (1/m), and its temperature (°C). */
  curve = new Float64Array(ALONG);
  hot = new Float64Array(ALONG).fill(20);
  /** Each layer's lasting stretch, the drift of its yield range (Pa), and how much it has flowed. */
  private lasting = new Float64Array(ALONG * LAYERS);
  private drift = new Float64Array(ALONG * LAYERS);
  worked = new Float64Array(ALONG * LAYERS);
  stress = new Float64Array(ALONG * LAYERS);
  /** Bending moment (N m) and how it grows with curvature. */
  moment = new Float64Array(ALONG);
  private firm = new Float64Array(ALONG);
  /** Joints between the pieces, x and y: the first two are in the vice. */
  x = new Float64Array(ALONG + 1);
  y = new Float64Array(ALONG + 1);
  /** The pull on the held point (N). */
  force: [number, number] = [0, 0];

  constructor(metal: Metal, length = 0.4, thick = 0.01, wide = 0.03) {
    this.metal = metal;
    this.length = length;
    this.thick = thick;
    this.wide = wide;
    this.step = length / ALONG;
    this.shape(this.curve);
  }
  height(layer: number): number {
    return (((layer + 0.5) / LAYERS) * this.thick) / 2;
  }

  /** One piece's moment at a curvature, and its slope; keeps the flow if asked. */
  private answer(i: number, curve: number, keep: boolean): [number, number] {
    const E = this.metal.young * stiff(this.hot[i]!, this.metal);
    const Y = this.metal.yield * strong(this.hot[i]!, this.metal);
    const soft = strong(this.hot[i]!, this.metal);
    // Half the hardening moves the yield range along (so bending back is easier), half widens it.
    const H = (this.metal.hardening * soft) / 2;
    let m = 0;
    let slope = 0;
    const strip = (2 * this.wide * this.thick) / 2 / LAYERS;
    for (let j = 0; j < LAYERS; j++) {
      const k = i * LAYERS + j;
      const y = this.height(j);
      let s = E * (curve * y - this.lasting[k]!);
      let grow = E;
      const off = s - this.drift[k]! * soft;
      const over = Math.abs(off) - (Y + H * this.worked[k]!);
      if (over > 0) {
        const flow = over / (E + 2 * H);
        const way = Math.sign(off);
        s -= E * flow * way;
        grow = (E * 2 * H) / (E + 2 * H);
        if (keep) {
          this.lasting[k]! += flow * way;
          this.drift[k]! += (H / Math.max(soft, 1e-6)) * flow * way;
          this.worked[k]! += flow;
        }
      }
      if (keep) this.stress[k] = s;
      m += s * y * strip;
      slope += grow * y * y * strip;
    }
    return [m, slope];
  }

  /** Where the joints are for these curvatures. */
  private shape(curve: Float64Array): void {
    let turn = 0;
    this.x[0] = this.y[0] = 0;
    for (let i = 0; i < ALONG; i++) {
      turn += curve[i]! * this.step;
      const mid = turn - (curve[i]! * this.step) / 2;
      this.x[i + 1] = this.x[i]! + Math.cos(mid) * this.step;
      this.y[i + 1] = this.y[i]! + Math.sin(mid) * this.step;
    }
  }
  /** Direction of the far end (radians). */
  turned(): number {
    return this.curve.reduce((a, b) => a + b, 0) * this.step;
  }

  /**
   * Finds the bend for a spring of a given firmness (N/m) from joint `held`
   * to a point: the least work, by Newton's method. The spring ties every
   * piece to every other, but only through the two coordinates of the held
   * joint, so the equations come apart (Woodbury) into one division a piece
   * and a 2 by 2 solve.
   */
  pull(held: number, px: number, py: number, firm: number): void {
    const n = ALONG;
    const curve = this.curve;
    const trial = new Float64Array(n);
    const by = new Float64Array(n);
    const work = (c: Float64Array): number => {
      // The gradient's size, in metres: what Newton's method is to bring to nothing.
      this.shape(c);
      const fx = firm * (px - this.x[held]!);
      const fy = firm * (py - this.y[held]!);
      let sum = 0;
      for (let i = 0; i < n; i++) {
        const [m, k] = this.answer(i, c[i]!, false);
        this.moment[i] = m;
        this.firm[i] = k;
        const jx = i < held ? -(this.y[held]! - this.y[i]!) : 0;
        const jy = i < held ? this.x[held]! - this.x[i]! : 0;
        by[i] = jx * fx + jy * fy - m;
        sum += by[i]! ** 2;
      }
      return sum;
    };
    let bad = work(curve);
    const tiny = (1e-5 * this.metal.yield * this.wide * this.thick ** 2) ** 2 * n;
    for (let round = 0; round < 30 && bad > tiny; round++) {
      // (D + firm · step · J Jᵀ) δ = by, with J the lever arms of each piece.
      let axx = 0;
      let axy = 0;
      let ayy = 0;
      let bx = 0;
      let byy = 0;
      const jx = new Float64Array(n);
      const jy = new Float64Array(n);
      for (let i = 0; i < held; i++) {
        jx[i] = -(this.y[held]! - this.y[i]!);
        jy[i] = this.x[held]! - this.x[i]!;
        const d = 1 / this.firm[i]!;
        axx += jx[i]! * jx[i]! * d;
        axy += jx[i]! * jy[i]! * d;
        ayy += jy[i]! * jy[i]! * d;
        bx += jx[i]! * by[i]! * d;
        byy += jy[i]! * by[i]! * d;
      }
      const c = firm > 0 ? 1 / (firm * this.step) : Infinity;
      let sx = 0;
      let sy = 0;
      if (firm > 0) {
        const p = axx + c;
        const q = ayy + c;
        const det = p * q - axy * axy;
        sx = (q * bx - axy * byy) / det;
        sy = (p * byy - axy * bx) / det;
      }
      const step = new Float64Array(n);
      let most = 0;
      for (let i = 0; i < n; i++) {
        step[i] = (by[i]! - jx[i]! * sx - jy[i]! * sy) / this.firm[i]!;
        most = Math.max(most, Math.abs(step[i]!));
      }
      // No more than so much of a turn at once, and shorter still if things got worse.
      let share = Math.min(1, 6 / Math.max(most, 1e-9));
      let next = bad;
      for (let tries = 0; tries < 6; tries++) {
        for (let i = 0; i < n; i++) trial[i] = curve[i]! + step[i]! * share;
        next = work(trial);
        if (next < bad || tries === 5) break;
        share *= 0.4;
      }
      curve.set(trial);
      if (Math.abs(next - bad) < 1e-9 * bad) break;
      bad = next;
    }
    for (let i = 0; i < n; i++) this.moment[i] = this.answer(i, curve[i]!, true)[0];
    this.shape(curve);
    this.force = [firm * (px - this.x[held]!), firm * (py - this.y[held]!)];
  }
  /** Nothing pulling: every piece unbends (or gives way, if it is hot) until its moment is nothing. */
  free(): void {
    this.pull(1, 0, 0, 0);
    this.force = [0, 0];
  }

  /** Heat along the bar and out of its faces; `torch` warms the pieces round one of them (W/m² at its middle). */
  warm(dt: number, torch: { at: number; power: number } | null, air = 25): void {
    const m = this.metal;
    const each = m.density * m.heat;
    const spread = (m.conducts / each) * (dt / this.step ** 2);
    const parts = Math.max(1, Math.ceil(spread / 0.4));
    const next = new Float64Array(ALONG);
    for (let p = 0; p < parts; p++) {
      for (let i = 0; i < ALONG; i++) {
        const t = this.hot[i]!;
        const left = i > 0 ? this.hot[i - 1]! : 20 + (t - 20) * 0.8; // the vice draws heat off
        const right = i < ALONG - 1 ? this.hot[i + 1]! : t;
        const k = t + 273;
        const lost = air * (t - 20) + 0.8 * 5.67e-8 * (k ** 4 - 293 ** 4);
        let gain = 0;
        if (torch) {
          const d = ((i + 0.5) * this.step - torch.at) / 0.03;
          gain = torch.power * Math.exp(-d * d);
        }
        next[i] = clamp(t + (spread / parts) * (left + right - 2 * t) + ((gain - 2 * lost) / (each * this.thick)) * (dt / parts), 20, m.melts - 30);
      }
      this.hot.set(next);
    }
  }
}
