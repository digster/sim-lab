/// <reference path="../../../sdk/web/simlab.d.ts" />
// Path Optimisation: several ideas for the whole movement, each improved at
// once: shorter, and clear of the balls. The best is carried out.

import { C, num, type Params, Plane, random, SERIES, Ui } from "../shared/kit.ts";
import { Arm, type Ball, BALLS, places, poses } from "../shared/arm.ts";
import { drawArm, drawBalls, drawBase, drawTarget } from "../shared/bench.ts";
import { Ideas, type Movement } from "./chomp.ts";

const plane = new Plane(-1.72, -1.72, 1.72, 1.72);
let arm = new Arm(4);
/** A second arm, to try poses with. */
let scratch = new Arm(4);
let balls: Ball[] = BALLS.map((b) => ({ ...b }));
let target: [number, number] = [-1, 0.2];
let ideas: Ideas;
/** The one being carried out. */
let chosen: Movement | null = null;
let made = "";
let next = places(9, 1.6, balls);
let clock = 0;
let phase: "thinking" | "moving" | "there" = "thinking";
let held: number | "target" | null = null;
const rand = random(21);

/** Somewhere clear of the balls. */
function begin(): void {
  arm.angle.fill(-0.5);
  arm.angle[0] = -1.2;
  arm.place();
}
function think(params: Params): void {
  const goals = poses(arm, ...target, balls, rand, 4, 0.02);
  // Nowhere to put the arm: aim there all the same, and see how near it gets.
  if (goals.length === 0) goals.push(...poses(arm, ...target, [], rand, 1, -9));
  if (goals.length === 0) goals.push(arm.angle.slice());
  ideas = new Ideas(arm, goals, Math.round(num(params, "ideas", 6)), rand);
  chosen = null;
  phase = "thinking";
  clock = 0;
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const joints = Math.round(num(params, "joints", 4));
  const key = JSON.stringify([joints, params.ideas]);
  if (key !== made) {
    made = key;
    arm = new Arm(joints);
    arm.bend = 2.6;
    scratch = arm.copy();
    begin();
    think(params);
  }
  const w = { margin: num(params, "margin", 0.12), avoid: num(params, "avoid", 300), smooth: num(params, "smooth", 1) };
  if (lab.delta > 0) {
    clock += lab.delta;
    if (phase === "thinking") {
      for (let i = 0; i < Math.round(num(params, "speed", 3)); i++) ideas.improve(balls, ...target, w);
      // Carried out once there is a clear one that has had time to settle, or after long enough without.
      const m = ideas.list[ideas.best]!;
      if (held === null && clock > 1.2 && ((ideas.rounds > 150 && m.clear && m.age > 60) || ideas.rounds > 1500)) {
        if (m.clear) {
          chosen = m;
          phase = "moving";
        } else phase = "there";
        clock = 0;
      }
    } else if (phase === "moving") {
      const share = clock / Math.max(1, chosen!.length() * 0.32);
      arm.angle.set(chosen!.at(share));
      arm.place();
      if (share >= 1) {
        phase = "there";
        clock = 0;
        arm.limit();
      }
    } else if (clock > 1 && params.target === "Jumps about" && held === null) {
      target = next();
      think(params);
    }
  }

  const ui = Ui.begin(lab);
  const { ctx, u } = ui;
  const side = Math.min(236, ui.w * 0.37);
  plane.fit(lab, [6, 6, side + 12, 22]);
  // Room each ball is given.
  ctx.strokeStyle = "rgba(240, 100, 90, 0.35)";
  ctx.setLineDash([3 * u, 4 * u]);
  for (const b of balls) {
    ctx.beginPath();
    ctx.arc(plane.x(b.x), plane.y(b.y), (b.r + w.margin) * plane.scale, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  drawBalls(ui, plane, balls, typeof held === "number" ? held : -1);
  const best = chosen ? ideas.list.indexOf(chosen) : ideas.best;
  ideas.list.forEach((m, k) => {
    // The hand's way along each idea, and the arm at stages of the best.
    const colour = SERIES[k % SERIES.length]!;
    const xs: number[] = [];
    const ys: number[] = [];
    m.q.forEach((q, i) => {
      scratch.angle.set(q);
      scratch.place();
      xs.push(scratch.x[scratch.n]!);
      ys.push(scratch.y[scratch.n]!);
      if (k === best && i % 3 === 0) drawArm(ui, plane, scratch, colour, 0.16, false);
    });
    ctx.strokeStyle = colour;
    ctx.lineWidth = (k === best ? 2.4 : 1.2) * u;
    ctx.globalAlpha = k === best ? 1 : 0.55;
    ctx.beginPath();
    xs.forEach((x, i) => (i ? ctx.lineTo(plane.x(x), plane.y(ys[i]!)) : ctx.moveTo(plane.x(x), plane.y(ys[i]!))));
    ctx.stroke();
    ctx.globalAlpha = 1;
  });
  drawBase(ui, plane);
  drawArm(ui, plane, arm, "#c9d1de");
  drawTarget(ui, plane, ...target, arm.off(...target) < 0.01);

  const left = ui.w - side - 8;
  const m = ideas.list[best]!;
  const under = ui.panel(left, 8, side, "Path Optimisation", phase === "thinking" ? `improving ${ideas.list.length} idea${ideas.list.length === 1 ? "" : "s"}, round ${ideas.rounds}` : phase === "moving" ? "carrying out the best" : m.clear ? "there" : "no way found", [
    m.room > 0 ? ["room at its tightest", `${(m.room * 1000).toFixed(0)} mm`] : ["room at its tightest", `${(-m.room * 1000).toFixed(0)} mm inside`, C.red],
    ["joints will turn", `${((m.length() * 180) / Math.PI).toFixed(0)}° in all`],
    ["ideas dropped", `${ideas.dropped}`],
  ]);
  const costs = ideas.list.flatMap((q) => q.history.filter(Number.isFinite));
  ui.chart(left, under + 8, side, Math.min(210, ui.h - under - 34), {
    title: "Cost of each idea",
    series: ideas.list.map((q, k) => ({ name: `${k + 1}`, colour: SERIES[k % SERIES.length]!, x: q.history.map((_, i) => ideas.rounds - q.history.length + i), y: q.history.map((c) => Math.max(c, 0.05)), width: k === best ? 2.4 : 1.2 })),
    x: { min: Math.max(0, ideas.rounds - 500), max: Math.max(60, ideas.rounds) },
    y: { min: Math.max(0.05, Math.min(1, ...costs) * 0.8), max: Math.max(10, ...costs) * 1.2, log: true },
    unit: "rounds",
  });
  ui.hint("drag the target or a ball · scroll on a ball to size it · R: put back");
}
export function pointer(event: LabPointerEvent, lab: Lab): void {
  const [x, y] = plane.at(event.x, event.y);
  const params = lab.params as Params;
  const on = balls.findIndex((b) => Math.hypot(x - b.x, y - b.y) < b.r);
  if (event.kind === "wheel") {
    if (on < 0) return;
    balls[on]!.r = Math.min(0.6, Math.max(0.06, balls[on]!.r * Math.exp(-(event.delta ?? 0) * 0.001)));
    think(params);
  } else if (event.kind === "down") {
    held = on >= 0 ? on : "target";
    if (held === "target") {
      target = [x, y];
      think(params);
    }
  } else if (event.kind === "up" || event.kind === "leave") {
    if (held !== null) think(params);
    held = null;
  } else if (held === "target") {
    target = [x, y];
    chosen = null;
    phase = "thinking"; // the ideas there are follow the target; new ones come when it is let go
  } else if (typeof held === "number") {
    balls[held]!.x = x;
    balls[held]!.y = y;
    if (phase !== "thinking") think(params);
  }
}
export function key(event: LabKeyEvent, lab: Lab): void {
  if (event.kind !== "down" || event.code !== "KeyR") return;
  begin();
  balls = BALLS.map((b) => ({ ...b }));
  next = places(9, 1.6, balls);
  think(lab.params as Params);
}
