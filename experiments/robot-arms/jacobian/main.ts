/// <reference path="../../../sdk/web/simlab.d.ts" />
// Jacobian Methods: how the hand moves for a small turn of each joint, used
// backwards. The ellipse shows how easily the hand moves each way; when it
// goes flat the arm is at a singularity, and the methods part company.

import { C, num, type Params } from "../shared/kit.ts";
import { Bench } from "../shared/bench.ts";
import { ellipse, iterate, jacobian, type Way } from "./jacobian.ts";

const bench = new Bench({
  title: "Jacobian Methods",
  step(arm, tx, ty, params: Params) {
    iterate(arm, tx, ty, String(params.way) as Way, num(params, "damping", 0.15), num(params, "reach", 0.3), num(params, "ease", 0));
  },
  rows(arm) {
    const e = ellipse(jacobian(arm));
    return [["ease of moving, worst way", `${((100 * e.short) / Math.max(e.long, 1e-9)).toFixed(0)}% of best`]];
  },
  over(ui, plane, arm, params) {
    const J = jacobian(arm);
    const { ctx, u } = ui;
    const [hx, hy] = [plane.x(arm.x[arm.n]!), plane.y(arm.y[arm.n]!)];
    if (params.ellipse !== false) {
      const e = ellipse(J);
      const s = 0.14 * plane.scale;
      ctx.strokeStyle = C.aqua;
      ctx.fillStyle = "rgba(60, 200, 180, 0.12)";
      ctx.lineWidth = 1.5 * u;
      ctx.beginPath();
      ctx.ellipse(hx, hy, Math.max(e.long * s, 1), Math.max(e.short * s, 1), -e.turn, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (params.columns === true) {
      // Where a small turn of each joint would take the hand.
      for (let i = 0; i < arm.n; i++) {
        ctx.strokeStyle = C.violet;
        ctx.lineWidth = 1.5 * u;
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(hx + J.jx[i]! * 0.25 * plane.scale, hy - J.jy[i]! * 0.25 * plane.scale);
        ctx.stroke();
        ui.text(`${i + 1}`, (hx + J.jx[i]! * 0.27 * plane.scale) / u, (hy - J.jy[i]! * 0.27 * plane.scale) / u + 4, { size: 9.5, colour: C.violet, align: "center" });
      }
    }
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
