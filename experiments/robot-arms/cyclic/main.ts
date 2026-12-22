/// <reference path="../../../sdk/web/simlab.d.ts" />
// Cyclic Coordinate Descent: joint by joint, from the hand to the base, each
// turned until the hand points at the target.

import { C, num, type Params } from "../shared/kit.ts";
import { Bench } from "../shared/bench.ts";
import { sweep, turn } from "./ccd.ts";

/** With single joints shown: whose turn it is next. */
let next = 0;
let last = -1;
const bench = new Bench({
  title: "Cyclic Descent",
  step(arm, tx, ty, params: Params) {
    const most = (num(params, "most", 180) * Math.PI) / 180;
    const base = params.from === "Base";
    if (params.single === true) {
      next = next % arm.n;
      last = base ? next : arm.n - 1 - next;
      turn(arm, last, tx, ty, most);
      next = (next + 1) % arm.n;
    } else {
      last = -1;
      sweep(arm, tx, ty, most, base);
    }
  },
  over(ui, plane, arm) {
    if (last < 0) return;
    // The joint that has just turned, and the line it turned the hand onto.
    const { ctx, u } = ui;
    ctx.strokeStyle = C.aqua;
    ctx.lineWidth = 1.5 * u;
    ctx.setLineDash([5 * u, 4 * u]);
    ctx.beginPath();
    ctx.moveTo(plane.x(arm.x[last]!), plane.y(arm.y[last]!));
    ctx.lineTo(plane.x(bench.target[0]), plane.y(bench.target[1]));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(plane.x(arm.x[last]!), plane.y(arm.y[last]!), 10 * u, 0, Math.PI * 2);
    ctx.stroke();
  },
});
export function draw(lab: Lab): void {
  bench.frame(lab);
}
export function pointer(event: LabPointerEvent): void {
  bench.pointer(event);
}
export function key(event: LabKeyEvent): void {
  bench.key(event);
}
