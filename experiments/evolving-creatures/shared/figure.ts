// Drawing creatures: bones pale, muscles red and thicker as they shorten.

import type { Body, Genome } from "./body.ts";
import { C, type Ui } from "./kit.ts";

/** A body at `x`, `y` screen functions (device pixels), `scale` pixels to the metre. */
export function drawBody(ui: Ui, body: Body, X: (x: number) => number, Y: (y: number) => number, scale: number, alpha = 1): void {
  const { ctx } = ui;
  const { joints, links } = body.genome;
  ctx.globalAlpha = alpha;
  ctx.lineCap = "round";
  for (const pass of [1, 0]) {
    for (const l of links) {
      const muscle = l.swing > 0;
      if (muscle !== (pass === 1)) continue;
      const ax = body.x[l.a * 2]!;
      const ay = body.x[l.a * 2 + 1]!;
      const bx = body.x[l.b * 2]!;
      const by = body.x[l.b * 2 + 1]!;
      const now = Math.hypot(ax - bx, ay - by);
      const rest = Math.hypot(joints[l.a]!.x - joints[l.b]!.x, joints[l.a]!.y - joints[l.b]!.y);
      const squeeze = Math.max(-1, Math.min(1, (rest - now) / (rest * 0.3)));
      ctx.strokeStyle = muscle ? `rgb(${Math.round(190 + 60 * squeeze)}, ${Math.round(70 - 20 * squeeze)}, ${Math.round(80 - 20 * squeeze)})` : "#d8dce6";
      ctx.lineWidth = Math.max(1, scale * (muscle ? 0.06 + 0.035 * squeeze : 0.045));
      ctx.beginPath();
      ctx.moveTo(X(ax), Y(ay));
      ctx.lineTo(X(bx), Y(by));
      ctx.stroke();
    }
  }
  for (let i = 0; i < body.n; i++) {
    ctx.fillStyle = "#f2f4f9";
    ctx.strokeStyle = C.bg;
    ctx.lineWidth = Math.max(0.5, scale * 0.015);
    ctx.beginPath();
    ctx.arc(X(body.x[i * 2]!), Y(body.x[i * 2 + 1]!), Math.max(1.2, scale * 0.05), 0, 7);
    ctx.fill();
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** A creature standing still, fitted into a box (CSS pixels). */
export function drawGenome(ui: Ui, g: Genome, x: number, y: number, w: number, h: number): void {
  const { ctx, u } = ui;
  const xs = g.joints.map((j) => j.x);
  const ys = g.joints.map((j) => j.y);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const s = Math.min(w / Math.max(Math.max(...xs) - x0, 1.2), h / Math.max(Math.max(...ys) - y0, 1.2));
  const ox = x + (w - (Math.max(...xs) - x0) * s) / 2;
  for (const pass of [1, 0]) {
    for (const l of g.links) {
      if (l.swing > 0 !== (pass === 1)) continue;
      const a = g.joints[l.a]!;
      const b = g.joints[l.b]!;
      ctx.strokeStyle = l.swing > 0 ? "rgb(205, 72, 80)" : "#d8dce6";
      ctx.lineWidth = Math.max(1, s * 0.06) * u;
      ctx.beginPath();
      ctx.moveTo((ox + (a.x - x0) * s) * u, (y + h - (a.y - y0) * s) * u);
      ctx.lineTo((ox + (b.x - x0) * s) * u, (y + h - (b.y - y0) * s) * u);
      ctx.stroke();
    }
  }
}
