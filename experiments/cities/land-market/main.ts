/// <reference path="../../../sdk/web/simlab.d.ts" />
// Centres and Land: a plain with shops and homes spread evenly, and what
// becomes of it when shops compete and land has a price.

import { C, clamp, num, type Params, ramp, Ui } from "../shared/kit.ts";
import { H, Market, type Terms, W } from "./market.ts";

let market: Market;
let made = "";
let owed = 0;
let canvas: OffscreenCanvas;
let image: ImageData;
let place = { x: 0, y: 0, s: 1 };
let again = 0;
/** The row the section is taken along. */
let row = Math.floor(H / 2);
const past = { t: [] as number[], n: [] as number[] };

export function setup(): void {
  canvas = new OffscreenCanvas(W, H);
  image = canvas.getContext("2d")!.createImageData(W, H);
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const key = JSON.stringify([params.water, again]);
  if (key !== made) {
    made = key;
    market = new Market(1 + again, params.water === true);
    past.t.length = past.n.length = 0;
  }
  const t: Terms = { size: num(params, "size", 1.2), travel: num(params, "travel", 0.1), dear: num(params, "dear", 0.6), mind: num(params, "mind", 0.6), quick: num(params, "quick", 10) / 100 };
  if (lab.delta > 0) {
    owed += Math.min(lab.delta, 0.05) * 60 * num(params, "speed", 3);
    const until = performance.now() + 22;
    while (owed >= 1 && performance.now() < until) {
      owed--;
      market.step(t);
      if (market.step_ % 10 === 0) {
        past.t.push(market.step_);
        past.n.push(market.centres().length);
        if (past.t.length > 500) for (const k of ["t", "n"] as const) past[k] = past[k].filter((_, i) => i % 2 === 0);
      }
    }
    owed = Math.min(owed, 4);
  }
  const { shops, homes, price, wet } = market;
  const show = String(params.show);
  const px = image.data;
  const dearest = Math.max(1.5, ...price);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const o = i * 4;
      let c: number[];
      if (wet[i]) c = [32, 58, 88];
      else if (show === "Price of land") c = ramp(Math.sqrt(price[i]! / dearest));
      else {
        // Homes as warm light on dark ground, shops as orange on top.
        const h = clamp(homes[i]! / 4, 0, 1);
        const s = clamp(Math.log1p(shops[i]!) / 4.6, 0, 1);
        const lit = show === "Shops" ? 0 : h;
        const out = show === "Homes" ? 0 : s ** 1.6;
        c = [26 + 90 * lit + 240 * out, 30 + 105 * lit + 110 * out, 40 + 130 * lit - 20 * out];
      }
      px[o] = c[0]!;
      px[o + 1] = c[1]!;
      px[o + 2] = c[2]!;
      px[o + 3] = 255;
    }
  }
  canvas.getContext("2d")!.putImageData(image, 0, 0);
  const ui = Ui.begin(lab);
  const { ctx, u } = ui;
  const low = 118;
  const s = Math.min((ui.w - 12) / W, (ui.h - low - 34) / H);
  place = { x: (ui.w - s * W) / 2, y: 6, s };
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(canvas, place.x * u, place.y * u, W * s * u, H * s * u);
  const centres = market.centres();
  for (const c of centres) {
    ctx.strokeStyle = "rgba(255, 255, 255, 0.8)";
    ctx.lineWidth = 1.2 * u;
    ctx.beginPath();
    ctx.arc((place.x + (c.x + 0.5) * s) * u, (place.y + (c.y + 0.5) * s) * u, Math.max(3, Math.sqrt(c.size) * 0.9) * u, 0, 7);
    ctx.stroke();
  }
  ctx.setLineDash([4 * u, 4 * u]);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
  ctx.beginPath();
  ctx.moveTo(place.x * u, (place.y + (row + 0.5) * s) * u);
  ctx.lineTo((place.x + W * s) * u, (place.y + (row + 0.5) * s) * u);
  ctx.stroke();
  ctx.setLineDash([]);

  const y = ui.h - low - 18;
  const wide = Math.min(190, ui.w * 0.3);
  const all = centres.reduce((a, c) => a + c.size, 0);
  ui.panel(10, y, wide, "Centres and Land", `step ${market.step_.toLocaleString("en-GB")}`, [
    ["shopping centres", `${centres.length}`],
    ["the largest has", all ? `${((100 * centres[0]!.size) / all).toFixed(0)}% of trade` : "–"],
    ["dearest land", `${dearest.toFixed(1)} times`],
    ["most crowded homes", `${Math.max(...homes).toFixed(1)} times`],
  ]);
  const half = (ui.w - wide - 50) / 3;
  const xs = Array.from({ length: W }, (_, i) => i);
  ui.chart(wide + 20, y, half * 1.25, low, {
    title: "Along the dashed line",
    series: [
      { name: "land", colour: C.yellow, x: xs, y: xs.map((x) => price[row * W + x]!), width: 1.4 },
      { name: "homes", colour: C.blue, x: xs, y: xs.map((x) => homes[row * W + x]!), width: 1.4 },
    ],
    x: { min: 0, max: W },
    y: { min: 0, max: Math.max(3, ...xs.map((x) => Math.max(price[row * W + x]!, homes[row * W + x]!))) * 1.1 },
  });
  ui.chart(wide + 30 + half * 1.25, y, half * 0.85, low, {
    title: "Centres",
    series: [{ name: "", colour: C.orange, x: past.t, y: past.n }],
    x: { min: 0, max: Math.max(500, market.step_) },
    y: { min: 0, max: Math.max(10, ...past.n) * 1.1 },
  });
  ui.chart(wide + 40 + half * 2.1, y, half * 0.9, low, {
    title: "Size by rank",
    series: [{ name: "", colour: C.aqua, x: centres.map((_, i) => i + 1), y: centres.map((c) => c.size), dots: true }],
    x: { min: 0.9, max: 100, log: true },
    y: { min: 5, max: 3000, log: true },
  });
  ui.hint("click: open a big shop there · Shift-drag: move the dashed line · R: again");
}
export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (!market || event.kind === "wheel" || event.kind === "up" || event.kind === "leave") return;
  if (event.kind === "move" && !event.buttons) return;
  const u = lab.pixelRatio;
  const x = Math.floor((event.x / u - place.x) / place.s);
  const y = Math.floor((event.y / u - place.y) / place.s);
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  if (lab.keys.has("ShiftLeft") || lab.keys.has("ShiftRight")) row = y;
  else if (event.kind === "down") market.plant(x, y, 1.5, 60);
}
export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") again++;
}
