/// <reference path="../../../sdk/web/simlab.d.ts" />
// Foraging Trails: a few thousand ants, a nest, some food and whatever walls
// you put in their way.

import { C, clamp, num, type Params, Ui } from "../shared/kit.ts";
import { Colony, GROUNDS, H, type Habits, NEST, W } from "./colony.ts";

let colony: Colony;
let made = "";
let owed = 0;
let canvas: OffscreenCanvas;
let image: ImageData;
let place = { x: 0, y: 0, s: 1 };
let brush: { x: number; y: number } | null = null;
const past = { t: [] as number[], rate: [] as number[], trip: [] as number[] };
let mark = { tick: 0, brought: 0 };

export function setup(): void {
  canvas = new OffscreenCanvas(W, H);
  image = canvas.getContext("2d")!.createImageData(W, H);
}
const habits = (p: Params): Habits => ({ dry: num(p, "dry", 300), fades: num(p, "fades", 2) / 100, spreads: num(p, "spreads", 2) / 100, strict: num(p, "strict", 5), wander: num(p, "wander", 0.12), home: p.home === "Counting steps" ? "steps" : "scent" });

function paint(what: string, x0: number, y0: number, x1: number, y1: number, r: number): void {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0)) + 1;
  for (let k = 0; k <= steps; k++) {
    colony.disc(x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps, r, (at) => {
      const near = Math.hypot((at % W) - NEST.x, Math.floor(at / W) - NEST.y) < NEST.r + 2;
      if (what === "Wall" && !near) {
        colony.wall[at] = 1;
        colony.food[at] = 0;
      } else if (what === "Food" && !near) {
        colony.wall[at] = 0;
        colony.food[at] = 60;
      } else if (what === "Clear") colony.wall[at] = colony.food[at] = 0;
      else if (what === "Wipe scent") colony.toFood[at] = colony.toHome[at] = 0;
    });
  }
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const count = Math.round(num(params, "ants", 2000));
  const key = JSON.stringify([count, params.ground]);
  if (key !== made) {
    made = key;
    colony = new Colony(count, habits(params), 1);
    GROUNDS[String(params.ground)]?.(colony);
    past.t.length = past.rate.length = past.trip.length = 0;
    mark = { tick: 0, brought: 0 };
  }
  colony.habits = habits(params);
  if (lab.delta > 0) {
    owed += Math.min(lab.delta, 0.05) * 60 * num(params, "ticks", 3);
    const until = performance.now() + 24;
    while (owed >= 1 && performance.now() < until) {
      owed--;
      colony.step();
      if (colony.tick - mark.tick >= 100) {
        past.t.push(colony.tick);
        past.rate.push(colony.brought - mark.brought);
        past.trip.push(colony.trip);
        mark = { tick: colony.tick, brought: colony.brought };
        if (past.t.length > 600) for (const k of ["t", "rate", "trip"] as const) past[k].shift();
      }
    }
    owed = Math.min(owed, 6);
  }

  // Ground, scents, food and walls.
  const show = String(params.show);
  const px = image.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const o = i * 4;
      let [r, g, b] = [30, 27, 24];
      if (colony.wall[i]) [r, g, b] = [92, 96, 108];
      else if (colony.food[i]! > 0) {
        const s = 0.55 + 0.45 * clamp(colony.food[i]! / 40, 0, 1);
        [r, g, b] = [70 * s, 205 * s, 90 * s];
      } else {
        const f = show === "Way home" ? 0 : Math.sqrt(colony.toFood[i]!);
        const h = show === "Way to food" || colony.habits.home === "steps" ? 0 : Math.sqrt(colony.toHome[i]!) * (show === "Way home" ? 1 : 0.55);
        r += 215 * f + 25 * h;
        g += 105 * f + 70 * h;
        b += 10 * f + 165 * h;
      }
      px[o] = r;
      px[o + 1] = g;
      px[o + 2] = b;
      px[o + 3] = 255;
    }
  }
  canvas.getContext("2d")!.putImageData(image, 0, 0);
  const ui = Ui.begin(lab);
  const { ctx, u } = ui;
  const low = 108;
  const s = Math.min((ui.w - 12) / W, (ui.h - low - 34) / H);
  place = { x: (ui.w - s * W) / 2, y: 6, s };
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(canvas, place.x * u, place.y * u, W * s * u, H * s * u);
  const X = (x: number): number => (place.x + x * s) * u;
  const Y = (y: number): number => (place.y + y * s) * u;
  ctx.fillStyle = "#8a6a45";
  ctx.beginPath();
  ctx.arc(X(NEST.x), Y(NEST.y), NEST.r * s * u, 0, 7);
  ctx.fill();
  ctx.fillStyle = "#1a120b";
  ctx.beginPath();
  ctx.arc(X(NEST.x), Y(NEST.y), NEST.r * 0.4 * s * u, 0, 7);
  ctx.fill();
  // Ants, in two batches: those with a crumb are brighter.
  const long = Math.max(1.1, 0.62 * s) * u;
  for (const laden of [0, 1]) {
    ctx.strokeStyle = laden ? "#d8ffb0" : "#e9e4da";
    ctx.lineWidth = Math.max(1, 0.42 * s) * u;
    ctx.beginPath();
    for (let i = 0; i < colony.count; i++) {
      if (colony.carrying[i] !== laden || colony.since[i]! < 0) continue;
      const c = Math.cos(colony.dir[i]!) * long;
      const q = Math.sin(colony.dir[i]!) * long;
      ctx.moveTo(X(colony.x[i]!) - c, Y(colony.y[i]!) - q);
      ctx.lineTo(X(colony.x[i]!) + c, Y(colony.y[i]!) + q);
    }
    ctx.stroke();
  }

  const y = ui.h - low - 18;
  const wide = Math.min(236, ui.w * 0.36);
  const out = colony.carrying.reduce((a, b) => a + b, 0);
  ui.panel(10, y, wide, "Foraging Trails", `${colony.count.toLocaleString("en-GB")} ants, tick ${colony.tick.toLocaleString("en-GB")}`, [
    ["crumbs brought home", colony.brought.toLocaleString("en-GB")],
    ["carrying one now", `${out}`],
    ["the way back takes", colony.trip ? `${colony.trip.toFixed(0)} ticks` : "–"],
    ["got lost", `${colony.lost}`],
  ]);
  const half = (ui.w - wide - 40) / 2;
  const span = { min: past.t[0] ?? 0, max: Math.max(2000, past.t[past.t.length - 1] ?? 0) };
  ui.chart(wide + 20, y, half, low, { title: "Crumbs in 100 ticks", series: [{ name: "", colour: C.green, x: past.t, y: past.rate }], x: span, y: { min: 0, max: Math.max(20, ...past.rate) * 1.1 } });
  ui.chart(wide + 30 + half, y, half, low, { title: "Ticks on the way back", series: [{ name: "", colour: C.orange, x: past.t, y: past.trip }], x: span, y: { min: 0, max: Math.max(200, ...past.trip) * 1.1 } });
  ui.hint("draw with the chosen brush · R: start again · C: clear walls and food");
}
export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (!colony || event.kind === "wheel") return;
  const u = lab.pixelRatio;
  const x = (event.x / u - place.x) / place.s;
  const y = (event.y / u - place.y) / place.s;
  if (event.kind === "down" && x > 0 && y > 0 && x < W && y < H) brush = { x, y };
  else if (event.kind === "up" || event.kind === "leave") brush = null;
  if (!brush) return;
  paint(String(lab.params.brush), brush.x, brush.y, x, y, num(lab.params as Params, "width", 2.5));
  brush = { x, y };
}
export function key(event: LabKeyEvent): void {
  if (event.kind !== "down") return;
  if (event.code === "KeyR") made = "";
  if (event.code === "KeyC" && colony) paint("Clear", W / 2, H / 2, W / 2, H / 2, W);
}
