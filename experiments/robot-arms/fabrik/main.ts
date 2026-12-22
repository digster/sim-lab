/// <reference path="../../../sdk/web/simlab.d.ts" />
// FABRIK: the hand is put on the target and the arm dragged after it, then the
// base is put back and the arm dragged after that. The violet line is the
// half-way shape, on the target but off its mount.

import type { Params } from "../shared/kit.ts";
import { Bench, type Try } from "../shared/bench.ts";
import { round } from "./fabrik.ts";

const how: Try = {
  title: "FABRIK",
  ghost: null,
  step(arm, tx, ty, params: Params) {
    const half = round(arm, tx, ty);
    how.ghost = params.half === false ? null : half;
  },
};
const bench = new Bench(how);
export function draw(lab: Lab): void {
  bench.frame(lab);
}
export function pointer(event: LabPointerEvent): void {
  bench.pointer(event);
}
export function key(event: LabKeyEvent): void {
  bench.key(event);
}
