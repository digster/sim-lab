/// <reference path="../../../sdk/web/simlab.d.ts" />
// Passing Without Bumping: everyone walks straight at everyone else, and
// four ways of not colliding are tried.

import { C, num, type Params, Plane, SERIES, Ui } from "../shared/kit.ts";
import { type Method, Walkers } from "./orca.ts";

const DT = 0.05;
let walkers: Walkers;
let made = "";
let owed = 0;
let plane = new Plane(0, 0, 10, 10);
let rest = 0;
const past = { t: [] as number[], go: [] as number[], dither: [] as number[] };
/** Where each has been lately. */
let trails: Float32Array[] = [];
const TRAIL = 60;
let head = 0;

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const scene = String(params.scene);
  const n = Math.round(num(params, "people", 60));
  const method = String(params.method) as Method;
  const key = JSON.stringify([scene, n, method]);
  if (key !== made) {
    made = key;
    walkers = new Walkers(scene, n, 1);
    plane = new Plane(0, 0, ...walkers.size);
    trails = Array.from({ length: n }, () => new Float32Array(TRAIL * 2).fill(Number.NaN));
    past.t.length = past.go.length = past.dither.length = 0;
    rest = 0;
  }
  owed += Math.min(lab.delta, 0.05) * num(params, "quick", 2);
  while (owed >= DT) {
    owed -= DT;
    if (scene === "Across a circle" && walkers.done === n) {
      rest += DT;
      if (rest > 3) {
        walkers.back();
        rest = 0;
        past.t.length = past.go.length = past.dither.length = 0;
      }
      continue;
    }
    walkers.step(DT, method, num(params, "horizon", 3));
    head = (head + 1) % TRAIL;
    trails.forEach((t, i) => {
      t[head * 2] = walkers.x[i]!;
      t[head * 2 + 1] = walkers.y[i]!;
    });
    if (Math.floor(walkers.time * 4) !== Math.floor((walkers.time - DT) * 4)) {
      past.t.push(walkers.time);
      past.go.push(walkers.progress() * 100);
      past.dither.push(walkers.dither);
      if (past.t.length > 480) for (const k of ["t", "go", "dither"] as const) past[k].shift();
    }
  }

  const ui = Ui.begin(lab);
  const { ctx, u } = ui;
  const side = Math.min(236, ui.w * 0.37);
  plane.fit(lab, [8, 8, side + 18, 26]);
  const s = plane.scale;
  ctx.strokeStyle = C.line;
  ctx.lineWidth = u;
  const [w, h] = walkers.size;
  if (scene === "Two streams") {
    for (const y of [0, h]) {
      ctx.beginPath();
      ctx.moveTo(plane.x(0), plane.y(y));
      ctx.lineTo(plane.x(w), plane.y(y));
      ctx.stroke();
    }
  }
  const colour = (i: number): string => (scene === "Across a circle" ? `hsl(${(i / n) * 360} 70% 62%)` : SERIES[walkers.kind[i]!]!);
  if (params.trails !== false) {
    ctx.lineWidth = 1.2 * u;
    ctx.globalAlpha = 0.4;
    trails.forEach((t, i) => {
      ctx.strokeStyle = colour(i);
      ctx.beginPath();
      let on = false;
      for (let k = 1; k <= TRAIL; k++) {
        const q = ((head + k) % TRAIL) * 2;
        const [x, y] = [t[q]!, t[q + 1]!];
        const p = ((head + k - 1 + TRAIL) % TRAIL) * 2;
        // Not across the seam, where those who leave come back in.
        const jump = Math.hypot(x - t[p]!, y - t[p + 1]!) > 1;
        if (Number.isNaN(x)) continue;
        if (on && !jump) ctx.lineTo(plane.x(x), plane.y(y));
        else ctx.moveTo(plane.x(x), plane.y(y));
        on = true;
      }
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
  }
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colour(i);
    const a = Math.atan2(-walkers.vy[i]!, walkers.vx[i]!);
    ctx.beginPath();
    ctx.ellipse(plane.x(walkers.x[i]!), plane.y(walkers.y[i]!), walkers.r * s * 0.68, walkers.r * s, a, 0, 7);
    ctx.fill();
    ctx.fillStyle = "rgba(12, 14, 20, 0.55)";
    ctx.beginPath();
    ctx.arc(plane.x(walkers.x[i]!), plane.y(walkers.y[i]!), walkers.r * s * 0.42, 0, 7);
    ctx.fill();
  }
  const left = ui.w - side - 8;
  const circle = scene === "Across a circle";
  const under = ui.panel(left, 8, side, "Without Bumping", method.toLowerCase(), [
    walkers.bumps ? ["bumps so far", `${walkers.bumps}`, C.red] : ["bumps so far", "none"],
    ["getting on at", `${(walkers.progress() * 100).toFixed(0)}% of their pace`],
    ["changing their minds", `${walkers.dither.toFixed(2)} m/s²`],
    circle ? ["across", `${walkers.done} of ${n}, ${walkers.time.toFixed(0)} s`] : ["time", `${walkers.time.toFixed(0)} s`],
  ]);
  const room = (ui.h - under - 44) / 2;
  const span = { min: past.t[0] ?? 0, max: Math.max((past.t[0] ?? 0) + 20, walkers.time) };
  ui.chart(left, under + 8, side, room, { title: "How well they get on (%)", series: [{ name: "", colour: C.green, x: past.t, y: past.go }], x: span, y: { min: Math.min(0, ...past.go), max: 105 }, unit: "s" });
  ui.chart(left, under + 14 + room, side, room, { title: "How much they change their minds", series: [{ name: "", colour: C.orange, x: past.t, y: past.dither }], x: span, y: { min: 0, max: Math.max(2, ...past.dither) * 1.1 }, unit: "s" });
  ui.hint("R: again");
}
export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") made = "";
}
