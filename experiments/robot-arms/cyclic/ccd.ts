// Cyclic coordinate descent (Wang and Chen, 1991): one joint at a time. With
// all others held, the best a joint can do is to turn until the hand lies on
// the line from the joint to the target. From the hand back to the base,
// round after round.

import { clamp } from "../shared/kit.ts";
import type { Arm } from "../shared/arm.ts";

/** Turns joint `i` as far as helps, but no more than `most` (radians). */
export function turn(arm: Arm, i: number, tx: number, ty: number, most = Math.PI): void {
  const hx = arm.x[arm.n]! - arm.x[i]!;
  const hy = arm.y[arm.n]! - arm.y[i]!;
  const gx = tx - arm.x[i]!;
  const gy = ty - arm.y[i]!;
  // The angle between "to the hand" and "to the target".
  const a = Math.atan2(hx * gy - hy * gx, hx * gx + hy * gy);
  arm.angle[i]! += clamp(a, -most, most);
  arm.limit();
  arm.place();
}
export function sweep(arm: Arm, tx: number, ty: number, most: number, baseFirst: boolean): void {
  for (let k = 0; k < arm.n; k++) turn(arm, baseFirst ? k : arm.n - 1 - k, tx, ty, most);
}
