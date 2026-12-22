/// <reference path="../../../sdk/web/simlab.d.ts" />
// Planning in Joint Space: on the left the arm among the balls, on the right
// the same thing as a map, first joint across and second joint up, where the
// arm is a dot and every ball a blob. Two trees feel their way until they
// meet.

import { C, hex, num, type Params, Plane, random, Ui } from "../shared/kit.ts";
import { Arm, type Ball, nearest, places, poses, THICK } from "../shared/arm.ts";
import { drawArm, drawBalls, drawBase, drawTarget } from "../shared/bench.ts";
import { Planner, wrap } from "./rrt.ts";

const plane = new Plane(-1.68, -1.68, 1.68, 1.68);
let arm = new Arm(2);
let ghost = new Arm(2);
/** Out of the first link's way, so that the maze has ways through. */
const BALLS: Ball[] = [
  { x: 0.95, y: 0.72, r: 0.2 },
  { x: -0.72, y: 0.98, r: 0.18 },
  { x: 1.05, y: -0.66, r: 0.22 },
  { x: -0.9, y: -0.82, r: 0.2 },
];
let balls: Ball[] = BALLS.map((b) => ({ ...b }));
let target: [number, number] = [-1.05, 0.15];
let planner: Planner | null = null;
let goals: Float64Array[] = [];
let made = "";
let next = places(31, 1.6, balls);
let phase: "growing" | "cutting corners" | "moving" | "there" | "no way" = "growing";
let clock = 0;
let gone = 0;
let held: number | "target" | null = null;
let rough = 0;
const rand = random(77);

const SIZE = 96;
let map: OffscreenCanvas;
let mapped = "";
const COLOURS = [C.orange, C.violet, C.aqua, C.magenta].map(hex);

export function setup(): void {
  map = new OffscreenCanvas(SIZE, SIZE);
}
/** Paints which poses touch which ball, for the first two joints with the others as they are. */
function survey(): void {
  const key = JSON.stringify([balls, arm.n, arm.n > 2 ? Array.from(arm.angle.slice(2), (v) => v.toFixed(2)) : 0]);
  if (key === mapped) return;
  mapped = key;
  const ctx = map.getContext("2d")!;
  const image = ctx.createImageData(SIZE, SIZE);
  ghost.angle.set(arm.angle);
  for (let j = 0; j < SIZE; j++) {
    ghost.angle[1] = (1 - (2 * (j + 0.5)) / SIZE) * Math.PI;
    for (let i = 0; i < SIZE; i++) {
      ghost.angle[0] = ((2 * (i + 0.5)) / SIZE - 1) * Math.PI;
      ghost.place();
      let hit = -1;
      for (let b = 0; b < balls.length && hit < 0; b++) {
        const { x, y, r } = balls[b]!;
        for (let l = 0; l < ghost.n; l++) {
          if (nearest(ghost.x[l]!, ghost.y[l]!, ghost.x[l + 1]!, ghost.y[l + 1]!, x, y)[0] < r + THICK) {
            hit = b;
            break;
          }
        }
      }
      const c = hit >= 0 ? COLOURS[hit % COLOURS.length]!.map((v) => 20 + v * 0.42) : Math.abs(ghost.angle[1]!) > arm.bend ? [38, 42, 52] : [16, 19, 27];
      image.data.set([c[0]!, c[1]!, c[2]!, 255], (j * SIZE + i) * 4);
    }
  }
  ctx.putImageData(image, 0, 0);
}
function plan(params: Params): void {
  goals = poses(arm, ...target, balls, rand, arm.n === 2 ? 2 : 5);
  planner = goals.length ? new Planner(arm, balls, arm.angle, goals, rand) : null;
  if (planner) planner.stride = num(params, "stride", 0.22);
  phase = planner && planner.free(arm.angle) ? "growing" : "no way";
  clock = 0;
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const joints = Math.round(num(params, "joints", 2));
  const key = JSON.stringify([joints, params.stride]);
  if (key !== made) {
    made = key;
    arm = new Arm(joints);
    arm.bend = 2.7;
    ghost = arm.copy();
    arm.angle.fill(-0.5);
    arm.angle[0] = -1.2;
    arm.place();
    plan(params);
  }
  if (lab.delta > 0 && held === null) {
    clock += lab.delta;
    if (phase === "growing" && planner) {
      const many = num(params, "speed", 4);
      for (let i = 0; i < many; i++) {
        if (planner.step()) {
          phase = "cutting corners";
          rough = planner.length();
          clock = 0;
          break;
        }
      }
      if (planner.trees[0].q.length > 6000) phase = "no way";
    } else if (phase === "cutting corners" && planner) {
      if (clock > 0.5) for (let i = 0; i < 6; i++) planner.shorten();
      if (clock > 1.7) {
        phase = "moving";
        gone = 0;
      }
    } else if (phase === "moving" && planner) {
      const all = planner.length();
      // Gently away and gently there.
      gone += lab.delta * 1.7 * Math.min(1, 0.15 + gone * 2.5, 0.12 + (all - gone) * 2.5);
      arm.angle.set(planner.at(gone));
      arm.limit();
      arm.place();
      if (gone >= all - 0.004) {
        phase = "there";
        clock = 0;
      }
    } else if (clock > 1.2 && params.target === "Jumps about") {
      target = next();
      plan(params);
    }
  }
  survey();

  const ui = Ui.begin(lab);
  const { ctx, u } = ui;
  const side = Math.min(ui.w * 0.42, ui.h - 130);
  plane.fit(lab, [4, 6, side + 18, 22]);
  drawBalls(ui, plane, balls, typeof held === "number" ? held : -1);
  balls.forEach((b, i) => {
    // The same colours as on the map.
    ctx.fillStyle = [C.orange, C.violet, C.aqua, C.magenta][i % 4]!;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.arc(plane.x(b.x), plane.y(b.y), b.r * plane.scale * 0.86, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  });
  // The ways to have the hand there, and stages of the movement.
  for (const g of goals) {
    ghost.angle.set(g);
    ghost.place();
    drawArm(ui, plane, ghost, C.green, 0.22, false);
  }
  if (planner?.path && phase !== "there") {
    const all = planner.length();
    for (let k = 1; k < 9; k++) {
      ghost.angle.set(planner.at((all * k) / 9));
      ghost.place();
      drawArm(ui, plane, ghost, C.blue, 0.13, false);
    }
  }
  drawBase(ui, plane);
  drawArm(ui, plane, arm, "#c9d1de");
  drawTarget(ui, plane, ...target, arm.off(...target) < 0.01);

  // The map.
  const left = ui.w - side - 10;
  const size = side;
  const top = 8;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(map, left * u, top * u, size * u, size * u);
  const X = (q: ArrayLike<number>): number => (left + ((wrap(q[0]!) / Math.PI + 1) / 2) * size) * u;
  const Y = (q: ArrayLike<number>): number => (top + ((1 - q[1]! / Math.PI) / 2) * size) * u;
  const join = (a: ArrayLike<number>, b: ArrayLike<number>): void => {
    if (Math.abs(X(a) - X(b)) > (size * u) / 2) return; // round the back
    ctx.moveTo(X(a), Y(a));
    ctx.lineTo(X(b), Y(b));
  };
  if (planner) {
    planner.trees.forEach((t, k) => {
      ctx.strokeStyle = k === 0 ? "rgba(150, 190, 255, 0.75)" : "rgba(140, 230, 150, 0.75)";
      ctx.lineWidth = u * 0.9;
      ctx.beginPath();
      t.q.forEach((q, i) => t.parent[i]! >= 0 && join(t.q[t.parent[i]!]!, q));
      ctx.stroke();
    });
    if (planner.path) {
      ctx.strokeStyle = C.warning;
      ctx.lineWidth = 2.4 * u;
      ctx.beginPath();
      planner.path.forEach((q, i) => i > 0 && join(planner!.path![i - 1]!, q));
      ctx.stroke();
    }
  }
  const dot = (q: ArrayLike<number>, colour: string, r: number): void => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(X(q), Y(q), r * u, 0, Math.PI * 2);
    ctx.fill();
  };
  goals.forEach((g) => dot(g, C.green, 4));
  dot(arm.angle, "#ffffff", 5);
  ui.text("joint 1 →", left + size - 6, top + size - 7, { size: 10, colour: C.text, align: "right" });
  ui.text(arm.n > 2 ? `joint 2 ↑  (${arm.n === 3 ? "joint 3" : `joints 3 to ${arm.n}`} as now)` : "joint 2 ↑", left + 6, top + 14, { size: 10, colour: C.text });

  const nodes = planner ? planner.trees[0].q.length + planner.trees[1].q.length : 0;
  ui.panel(left, top + size + 8, size, "Planning in Joint Space", goals.length === 0 ? "there is no way to have the hand there" : phase === "no way" ? "no way found" : phase, [
    ["poses in the trees", `${nodes}`],
    ["poses tried", planner ? planner.checks.toLocaleString("en-GB") : "–"],
    ["way found", planner?.path ? `${deg(rough)}, cut to ${deg(planner.length())}` : "not yet"],
  ]);
  ui.hint("drag the target or a ball · scroll on a ball to size it · R: put back");
}
const deg = (r: number): string => `${((r * 180) / Math.PI).toFixed(0)}°`;

export function pointer(event: LabPointerEvent, lab: Lab): void {
  const [x, y] = plane.at(event.x, event.y);
  if (Math.abs(x) > 1.8) return;
  const params = lab.params as Params;
  const on = balls.findIndex((b) => Math.hypot(x - b.x, y - b.y) < b.r);
  if (event.kind === "wheel") {
    if (on < 0) return;
    balls[on]!.r = Math.min(0.6, Math.max(0.06, balls[on]!.r * Math.exp(-(event.delta ?? 0) * 0.001)));
    plan(params);
  } else if (event.kind === "down") {
    held = on >= 0 ? on : "target";
    if (held === "target") target = [x, y];
  } else if (event.kind === "up" || event.kind === "leave") {
    if (held !== null) {
      held = null;
      plan(params);
    }
  } else if (held === "target") target = [x, y];
  else if (typeof held === "number") {
    balls[held]!.x = x;
    balls[held]!.y = y;
  }
}
export function key(event: LabKeyEvent): void {
  if (event.kind !== "down" || event.code !== "KeyR") return;
  balls = BALLS.map((b) => ({ ...b }));
  next = places(31, 1.6, balls);
  made = "";
}
