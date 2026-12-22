/// <reference path="../../../sdk/web/simlab.d.ts" />
// Desire Paths: a lawn, some gates, and people who would rather walk where
// others have.

import { C, num, type Params, Ui } from "../shared/kit.ts";
import { type Gate, Ground, H, type Habits, LAWNS, W } from "./ground.ts";

let ground: Ground;
let made = "";
let owed = 0;
let gates: Gate[] = [];
let laid = "";
let canvas: OffscreenCanvas;
let image: ImageData;
let place = { x: 0, y: 0, s: 1 };
let held = -1;
let brush = false;
const past = { t: [] as number[], bare: [] as number[], detour: [] as number[] };
/** Blades of grass, a grain a square. */
const grain = Float32Array.from({ length: W * H }, (_, i) => {
  const v = Math.sin(i * 12.9898 + Math.floor(i / W) * 78.233) * 43758.5453;
  return 0.86 + 0.28 * (v - Math.floor(v));
});
/** Length of straight paths between all gates, in squares: what "everyone straight" would need. */
const straight = (): number => gates.reduce((s, a, i) => s + gates.slice(i + 1).reduce((q, b) => q + Math.hypot(a.x - b.x, a.y - b.y), 0), 0);

export function setup(): void {
  canvas = new OffscreenCanvas(W, H);
  image = canvas.getContext("2d")!.createImageData(W, H);
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const lawn = String(params.lawn);
  if (lawn !== laid) {
    laid = lawn;
    gates = (LAWNS[lawn] ?? LAWNS["Six gates"]!).map((g) => ({ ...g }));
    made = "";
  }
  const people = Math.round(num(params, "people", 150));
  const key = JSON.stringify([lawn, people]);
  if (key !== made) {
    made = key;
    ground = new Ground(gates, people, 1);
    past.t.length = past.bare.length = past.detour.length = 0;
  }
  const h: Habits = { people, draw: num(params, "draw", 1.2), notice: num(params, "notice", 8), wear: num(params, "wear", 3) / 100, heals: num(params, "heals", 500) };
  if (lab.delta > 0) {
    owed += Math.min(lab.delta, 0.05) * 60 * num(params, "ticks", 6);
    const until = performance.now() + 22;
    while (owed >= 1 && performance.now() < until) {
      owed--;
      ground.step(h);
      if (ground.tick % 60 === 0) {
        past.t.push(ground.tick);
        past.bare.push(ground.bare());
        past.detour.push((ground.detour - 1) * 100);
        if (past.t.length > 500) for (const k of ["t", "bare", "detour"] as const) past[k] = past[k].filter((_, i) => i % 2 === 0);
      }
    }
    owed = Math.min(owed, 10);
  }
  const px = image.data;
  const lure = params.show === "What draws them";
  for (let i = 0; i < W * H; i++) {
    const o = i * 4;
    const w = ground.worn[i]!;
    const g = grain[i]!;
    let [r, q, b] = [58 * g, 96 * g, 42 * g];
    if (ground.shut[i]) [r, q, b] = [44, 82, 118];
    else if (lure) {
      const v = Math.min(1, ground.lure[i]! / 14);
      [r, q, b] = [40 + 210 * v, 44 + 150 * v * v, 70 + 20 * v];
    } else {
      const t = Math.min(1, w * 1.5);
      [r, q, b] = [r + (176 * g - r) * t, q + (146 * g - q) * t, b + (106 * g - b) * t];
    }
    px[o] = r;
    px[o + 1] = q;
    px[o + 2] = b;
    px[o + 3] = 255;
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
  const r = Math.max(1.2, 0.55 * s) * u;
  ctx.fillStyle = "#f4efe2";
  ctx.beginPath();
  for (let i = 0; i < ground.count; i++) {
    ctx.moveTo(X(ground.x[i]!) + r, Y(ground.y[i]!));
    ctx.arc(X(ground.x[i]!), Y(ground.y[i]!), r, 0, 7);
  }
  ctx.fill();
  gates.forEach((g, i) => {
    ctx.fillStyle = i === held ? C.warning : "#d9534f";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5 * u;
    ctx.beginPath();
    ctx.arc(X(g.x), Y(g.y), 7 * u, 0, 7);
    ctx.fill();
    ctx.stroke();
  });
  const y = ui.h - low - 18;
  const wide = Math.min(226, ui.w * 0.35);
  ui.panel(10, y, wide, "Desire Paths", `${people} people, tick ${ground.tick.toLocaleString("en-GB")}`, [
    ["lawn worn bare", `${((100 * ground.bare()) / (W * H)).toFixed(1)}%`],
    ["further than straight", `${((ground.detour - 1) * 100).toFixed(0)}%`],
    ["all straight ways together", `${straight().toFixed(0)}`],
  ]);
  const half = (ui.w - wide - 40) / 2;
  const span = { min: 0, max: Math.max(3000, ground.tick) };
  ui.chart(wide + 20, y, half, low, { title: "Squares worn bare", series: [{ name: "", colour: C.orange, x: past.t, y: past.bare }], x: span, y: { min: 0, max: Math.max(500, ...past.bare) * 1.1 } });
  ui.chart(wide + 30 + half, y, half, low, { title: "Further than straight (%)", series: [{ name: "", colour: C.blue, x: past.t, y: past.detour }], x: span, y: { min: 0, max: Math.max(20, ...past.detour) * 1.1 } });
  ui.hint("drag a gate · draw a pond · Shift-draw: grass again · R: a fresh lawn");
}
export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (!ground || event.kind === "wheel") return;
  const u = lab.pixelRatio;
  const x = (event.x / u - place.x) / place.s;
  const y = (event.y / u - place.y) / place.s;
  if (event.kind === "up" || event.kind === "leave") {
    held = -1;
    brush = false;
    return;
  }
  if (event.kind === "down") {
    held = gates.findIndex((g) => Math.hypot(g.x - x, g.y - y) < 6);
    brush = held < 0 && x > 0 && y > 0 && x < W && y < H;
  }
  if (held >= 0) {
    gates[held]!.x = Math.min(W - 6, Math.max(6, x));
    gates[held]!.y = Math.min(H - 6, Math.max(6, y));
  } else if (brush) {
    const clear = lab.keys.has("ShiftLeft") || lab.keys.has("ShiftRight");
    for (let j = -4; j <= 4; j++) {
      for (let i = -4; i <= 4; i++) {
        const [a, b] = [Math.floor(x + i), Math.floor(y + j)];
        if (i * i + j * j > 17 || a < 0 || b < 0 || a >= W || b >= H || gates.some((g) => Math.hypot(g.x - a, g.y - b) < 7)) continue;
        ground.shut[b * W + a] = clear ? 0 : 1;
        if (!clear) ground.worn[b * W + a] = 0;
      }
    }
  }
}
export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") made = laid = "";
}
