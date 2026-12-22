// The bench the planar methods are tried on: an arm, a target to drag, the
// shapes the arm goes through on its way, and how far it still is.

import { C, clamp, num, type Params, Plane, Ui } from "./kit.ts";
import { Arm, type Ball, places, THICK } from "./arm.ts";

export interface Try {
  /** One iteration. May leave a half-done shape in `ghost` to be drawn. */
  step(arm: Arm, tx: number, ty: number, params: Params): void;
  ghost?: { x: number[]; y: number[] } | null;
  title: string;
  /** Further rows for the panel, and further drawing over the arm. */
  rows?(arm: Arm, params: Params): [string, string][];
  over?(ui: Ui, plane: Plane, arm: Arm, params: Params): void;
}
const LINKS = "#c9d1de";

export function drawArm(ui: Ui, plane: Plane, arm: { n: number; x: ArrayLike<number>; y: ArrayLike<number> }, colour: string, alpha = 1, joints = true): void {
  const { ctx, u } = ui;
  ctx.globalAlpha = alpha;
  ctx.lineCap = "round";
  for (let i = 0; i < arm.n; i++) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2 * THICK * plane.scale * (1.25 - (0.75 * i) / arm.n);
    ctx.beginPath();
    ctx.moveTo(plane.x(arm.x[i]!), plane.y(arm.y[i]!));
    ctx.lineTo(plane.x(arm.x[i + 1]!), plane.y(arm.y[i + 1]!));
    ctx.stroke();
  }
  if (joints) {
    for (let i = 0; i <= arm.n; i++) {
      ctx.fillStyle = i === arm.n ? C.warning : "#3a4252";
      ctx.beginPath();
      ctx.arc(plane.x(arm.x[i]!), plane.y(arm.y[i]!), Math.max(2 * u, THICK * plane.scale * (i === arm.n ? 0.75 : 0.62)), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}
export function drawBase(ui: Ui, plane: Plane): void {
  const { ctx } = ui;
  const s = plane.scale;
  ctx.fillStyle = "#333b4a";
  ctx.beginPath();
  ctx.arc(plane.x(0), plane.y(0), 0.085 * s, 0, Math.PI * 2);
  ctx.fill();
}
export function drawBalls(ui: Ui, plane: Plane, balls: Ball[], held: number): void {
  const { ctx, u } = ui;
  balls.forEach((b, i) => {
    ctx.fillStyle = "#5a3440";
    ctx.strokeStyle = i === held ? "#ffffff" : C.red;
    ctx.lineWidth = 1.5 * u;
    ctx.beginPath();
    ctx.arc(plane.x(b.x), plane.y(b.y), b.r * plane.scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
}
export function drawTarget(ui: Ui, plane: Plane, x: number, y: number, reached: boolean): void {
  const { ctx, u } = ui;
  ctx.strokeStyle = reached ? C.good : C.orange;
  ctx.lineWidth = 2 * u;
  ctx.beginPath();
  ctx.arc(plane.x(x), plane.y(y), 9 * u, 0, Math.PI * 2);
  ctx.moveTo(plane.x(x) - 14 * u, plane.y(y));
  ctx.lineTo(plane.x(x) - 5 * u, plane.y(y));
  ctx.moveTo(plane.x(x) + 5 * u, plane.y(y));
  ctx.lineTo(plane.x(x) + 14 * u, plane.y(y));
  ctx.moveTo(plane.x(x), plane.y(y) - 14 * u);
  ctx.lineTo(plane.x(x), plane.y(y) - 5 * u);
  ctx.moveTo(plane.x(x), plane.y(y) + 5 * u);
  ctx.lineTo(plane.x(x), plane.y(y) + 14 * u);
  ctx.stroke();
}

export class Bench {
  readonly plane = new Plane(-1.72, -1.72, 1.72, 1.72);
  arm = new Arm(5);
  target: [number, number] = [0.9, 0.7];
  private how: Try;
  private made = "";
  private next = places(5, 1.6);
  private hold = false;
  private wait = 0;
  /** Since the target last jumped: iterations, how far off after each, and how much the joints have turned. */
  private error: number[] = [];
  private turned = 0;
  private took: number | null = null;
  private owed = 0;
  private trail: { x: Float64Array; y: Float64Array }[] = [];
  private cost = 0;

  constructor(how: Try) {
    this.how = how;
  }
  private jump(x: number, y: number): void {
    this.target = [x, y];
    this.error = [this.arm.off(x, y)];
    this.trail = [{ x: this.arm.x.slice(), y: this.arm.y.slice() }];
    this.turned = 0;
    this.took = null;
    this.wait = 0;
    if (this.how.ghost) this.how.ghost = null;
  }
  frame(lab: Lab): void {
    const params = lab.params as Params;
    const joints = Math.round(num(params, "joints", 5));
    const key = `${joints}`;
    if (key !== this.made) {
      this.made = key;
      this.arm = new Arm(joints);
      this.next = places(5, this.arm.reach);
      this.jump(...this.next());
    }
    const { arm } = this;
    arm.bend = (num(params, "bend", 180) * Math.PI) / 180;
    const what = String(params.target);
    if (!this.hold && lab.delta > 0) {
      if (what === "Jumps about") {
        this.wait += lab.delta;
        const done = this.took !== null || this.error.length > 400;
        if ((done && this.wait > 1.6) || this.wait > 7) this.jump(...this.next());
      } else if (what === "Runs round") {
        // A figure of eight, all of it within reach.
        const t = lab.time * 0.7;
        this.target = [1.15 * Math.sin(t), 0.35 + 0.75 * Math.sin(2 * t)];
      }
    }
    // Iterations: several a frame, or one every few frames so that each can be seen.
    if (lab.delta > 0) this.owed += lab.delta * num(params, "rate", 12);
    const from = performance.now();
    let count = 0;
    while (this.owed >= 1) {
      this.owed -= 1;
      if (this.took !== null && what !== "Runs round" && arm.off(...this.target) < 1e-4) continue;
      const before = arm.angle.slice();
      this.how.step(arm, ...this.target, params);
      count++;
      for (let i = 0; i < arm.n; i++) this.turned += Math.abs(Math.atan2(Math.sin(arm.angle[i]! - before[i]!), Math.cos(arm.angle[i]! - before[i]!)));
      const off = arm.off(...this.target);
      this.error.push(off);
      if (this.error.length > 600) this.error.shift();
      if (this.trail.length < 26) this.trail.push({ x: arm.x.slice(), y: arm.y.slice() });
      if (off < 0.001 && this.took === null) {
        this.took = this.error.length - 1;
        this.wait = 0;
      }
    }
    if (count > 0) this.cost += ((performance.now() - from) / count - this.cost) * 0.05;

    const ui = Ui.begin(lab);
    const { ctx, u } = ui;
    const side = Math.min(236, ui.w * 0.37);
    this.plane.fit(lab, [6, 6, side + 12, 22]);
    const { plane } = this;
    ctx.strokeStyle = C.line;
    ctx.setLineDash([4 * u, 5 * u]);
    ctx.lineWidth = u;
    ctx.beginPath();
    ctx.arc(plane.x(0), plane.y(0), arm.reach * plane.scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    if (what !== "Runs round" && params.trail !== false) {
      this.trail.forEach((t, i) => drawArm(ui, plane, { n: arm.n, ...t }, C.blue, 0.05 + 0.16 * (i / Math.max(1, this.trail.length)), false));
    }
    if (this.how.ghost) {
      ctx.strokeStyle = C.violet;
      ctx.lineWidth = 2 * u;
      ctx.beginPath();
      this.how.ghost.x.forEach((x, i) => (i ? ctx.lineTo(plane.x(x), plane.y(this.how.ghost!.y[i]!)) : ctx.moveTo(plane.x(x), plane.y(this.how.ghost!.y[i]!))));
      ctx.stroke();
    }
    drawBase(ui, plane);
    drawArm(ui, plane, arm, LINKS);
    this.how.over?.(ui, plane, arm, params);
    const off = arm.off(...this.target);
    drawTarget(ui, plane, ...this.target, off < 0.001);

    const left = ui.w - side - 8;
    const far = Math.hypot(...this.target) > arm.reach;
    const under = ui.panel(left, 8, side, this.how.title, far ? "the target is out of reach" : what === "Runs round" ? "following" : this.took !== null ? `there after ${this.took} iteration${this.took === 1 ? "" : "s"}` : `iteration ${this.error.length - 1}`, [
      ["still off by", off < 0.001 ? "under 1 mm" : `${(off * 1000).toFixed(0)} mm`],
      ["joints have turned", `${((this.turned * 180) / Math.PI).toFixed(0)}° in all`],
      ["an iteration takes", `${(this.cost * 1000).toFixed(this.cost < 0.01 ? 1 : 0)} µs`],
      ...(this.how.rows?.(arm, params) ?? []),
    ]);
    const ys = this.error.map((e) => Math.max(e * 1000, 0.01));
    ui.chart(left, under + 8, side, clamp(ui.h - under - 34, 60, 280), {
      title: "Distance left (mm)",
      series: [{ name: "", colour: C.orange, x: ys.map((_, i) => i), y: ys }],
      x: { min: 0, max: Math.max(12, ys.length - 1) },
      y: { min: 0.01, max: 3000, log: true },
      unit: "iterations",
    });
    ui.hint("drag the target anywhere · R: rest pose");
  }
  pointer(event: LabPointerEvent): void {
    if (event.kind === "wheel") return;
    const [x, y] = this.plane.at(event.x, event.y);
    if (event.kind === "down") {
      this.hold = true;
      this.jump(x, y);
    } else if (event.kind === "up" || event.kind === "leave") this.hold = false;
    else if (this.hold) {
      this.target = [x, y];
      this.took = null;
    }
  }
  key(event: LabKeyEvent): void {
    if (event.kind !== "down" || event.code !== "KeyR") return;
    this.arm.rest();
    this.jump(...this.target);
  }
}
