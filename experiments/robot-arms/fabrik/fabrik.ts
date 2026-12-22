// FABRIK: forward and backward reaching (Aristidou and Lasenby, 2011). No
// angles at all: move points. Put the hand on the target and pull each joint
// after it, keeping links their length; the base has then come off its
// mount, so put it back and pull the other way. Repeat.

import type { Arm } from "../shared/arm.ts";
import { clamp } from "../shared/kit.ts";

/** Moves point j to lie a link's length from point i, on the line it was on. */
function pull(x: number[], y: number[], i: number, j: number, length: number): void {
  const dx = x[j]! - x[i]!;
  const dy = y[j]! - y[i]!;
  const d = Math.hypot(dx, dy) || 1e-9;
  x[j] = x[i]! + (dx / d) * length;
  y[j] = y[i]! + (dy / d) * length;
}
/** Half a round: the hand on the target, and everything pulled after it. */
export function reachOut(x: number[], y: number[], lengths: ArrayLike<number>, tx: number, ty: number): void {
  const n = lengths.length;
  x[n] = tx;
  y[n] = ty;
  for (let i = n - 1; i >= 0; i--) pull(x, y, i + 1, i, lengths[i]!);
}
/** The other half: the base back on its mount. Joints that cannot bend so far are held to what they can. */
export function comeBack(x: number[], y: number[], lengths: ArrayLike<number>, bend: number): void {
  const n = lengths.length;
  x[0] = 0;
  y[0] = 0;
  let before = 0;
  for (let i = 0; i < n; i++) {
    pull(x, y, i, i + 1, lengths[i]!);
    let a = Math.atan2(y[i + 1]! - y[i]!, x[i + 1]! - x[i]!);
    if (i > 0 && bend < Math.PI) {
      const d = Math.atan2(Math.sin(a - before), Math.cos(a - before));
      const held = clamp(d, -bend, bend);
      if (held !== d) {
        a = before + held;
        x[i + 1] = x[i]! + lengths[i]! * Math.cos(a);
        y[i + 1] = y[i]! + lengths[i]! * Math.sin(a);
      }
    }
    before = a;
  }
}
/** Takes an arm's angles from its points. */
export function read(arm: Arm, x: number[], y: number[]): void {
  let before = 0;
  for (let i = 0; i < arm.n; i++) {
    const a = Math.atan2(y[i + 1]! - y[i]!, x[i + 1]! - x[i]!);
    arm.angle[i] = i === 0 ? a : Math.atan2(Math.sin(a - before), Math.cos(a - before));
    before = a;
  }
  arm.place();
}
/** A whole round. Returns the shape half-way, off its mount. */
export function round(arm: Arm, tx: number, ty: number): { x: number[]; y: number[] } {
  const x = Array.from(arm.x);
  const y = Array.from(arm.y);
  reachOut(x, y, arm.lengths, tx, ty);
  const half = { x: x.slice(), y: y.slice() };
  comeBack(x, y, arm.lengths, arm.bend);
  read(arm, x, y);
  return half;
}
