// Jacobian methods. Turn joint i a little and the hand moves at right angles
// to the line from the joint to it, by that line's length: column i of the
// Jacobian J. For small turns the hand moves by J Δθ. The question is the
// other way round: which Δθ moves the hand by e? There are more joints than
// needed, so there are many answers, and each method picks one.

import { clamp } from "../shared/kit.ts";
import type { Arm } from "../shared/arm.ts";

export interface Columns {
  jx: Float64Array;
  jy: Float64Array;
}
export function jacobian(arm: Arm): Columns {
  const jx = new Float64Array(arm.n);
  const jy = new Float64Array(arm.n);
  for (let i = 0; i < arm.n; i++) {
    jx[i] = -(arm.y[arm.n]! - arm.y[i]!);
    jy[i] = arm.x[arm.n]! - arm.x[i]!;
  }
  return { jx, jy };
}
/** J Jᵀ: a 2 by 2 matrix whose axes are the ways the hand moves most and least easily. */
export function square({ jx, jy }: Columns): [number, number, number] {
  let [a, b, d] = [0, 0, 0];
  for (let i = 0; i < jx.length; i++) {
    a += jx[i]! * jx[i]!;
    b += jx[i]! * jy[i]!;
    d += jy[i]! * jy[i]!;
  }
  return [a, b, d];
}
export type Way = "Transpose" | "Pseudoinverse" | "Damped least squares";

/** The turns that answer an error (ex, ey) of the hand. */
export function answer(J: Columns, ex: number, ey: number, way: Way, damping: number): Float64Array {
  const n = J.jx.length;
  const [a, b, d] = square(J);
  let fx: number;
  let fy: number;
  if (way === "Transpose") {
    // Pull on the hand with the error as if it were a force, and let each joint turn as it is pushed;
    // as far as takes the hand closest to the target, if it all stayed linear (Buss, 2004).
    const gx = a * ex + b * ey;
    const gy = b * ex + d * ey;
    const k = (ex * gx + ey * gy) / Math.max(gx * gx + gy * gy, 1e-12);
    fx = ex * k;
    fy = ey * k;
  } else {
    // (J Jᵀ + λ²)⁻¹ e. With λ = 0 it is the pseudoinverse: exact, and without bounds where J Jᵀ has no inverse.
    const l = way === "Pseudoinverse" ? 1e-12 : damping * damping;
    const det = (a + l) * (d + l) - b * b;
    fx = ((d + l) * ex - b * ey) / det;
    fy = ((a + l) * ey - b * ex) / det;
  }
  return Float64Array.from({ length: n }, (_, i) => J.jx[i]! * fx + J.jy[i]! * fy);
}
/** What a wish for other angles can have without moving the hand: the wish less the part that would (Liégeois, 1977). */
export function spare(J: Columns, wish: Float64Array): Float64Array {
  let [wx, wy] = [0, 0];
  for (let i = 0; i < wish.length; i++) {
    wx += J.jx[i]! * wish[i]!;
    wy += J.jy[i]! * wish[i]!;
  }
  const taken = answer(J, wx, wy, "Damped least squares", 0.02);
  return wish.map((v, i) => v - taken[i]!);
}

/** One iteration. The error is shortened to `reach` metres first, since J is only right nearby. */
export function iterate(arm: Arm, tx: number, ty: number, way: Way, damping: number, reach: number, ease: number): void {
  let ex = tx - arm.x[arm.n]!;
  let ey = ty - arm.y[arm.n]!;
  const e = Math.hypot(ex, ey);
  const k = Math.min(1, reach / Math.max(e, 1e-9));
  ex *= k;
  ey *= k;
  const J = jacobian(arm);
  const turns = answer(J, ex, ey, way, damping);
  if (ease > 0) {
    // A liking for even bends: each joint would rather be like the average of all.
    const mean = arm.angle.slice(1).reduce((s, v) => s + v, 0) / Math.max(1, arm.n - 1);
    const wish = Float64Array.from(arm.angle, (v, i) => (i === 0 ? 0 : ease * (mean - v)));
    spare(J, wish).forEach((v, i) => (turns[i]! += v));
  }
  for (let i = 0; i < arm.n; i++) arm.angle[i]! += clamp(turns[i]!, -3, 3);
  arm.limit();
  arm.place();
}
/** The ellipse of J Jᵀ: its half-axes and the first one's direction. */
export function ellipse(J: Columns): { long: number; short: number; turn: number } {
  const [a, b, d] = square(J);
  const mid = (a + d) / 2;
  const off = Math.hypot((a - d) / 2, b);
  return { long: Math.sqrt(mid + off), short: Math.sqrt(Math.max(0, mid - off)), turn: 0.5 * Math.atan2(2 * b, a - d) };
}
