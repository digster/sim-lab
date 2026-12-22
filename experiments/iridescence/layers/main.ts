/// <reference path="../../../sdk/web/simlab.d.ts" />
// Colour from Layers: a pile of clear films, what it sends back at every
// wavelength and slant, and the colour that makes.

import { C, clamp, num, type Params, SERIES, Ui } from "../shared/kit.ts";
import { colourOf, type Complex, type Layer, onScreen, pile, seen } from "./optics.ts";

/** Refractive indices. Metals and melanin soak light up: their second number. */
const STUFF: Record<string, Complex> = {
  Air: [1, 0],
  Water: [1.33, 0],
  "Soapy water": [1.34, 0],
  Oil: [1.47, 0],
  Glass: [1.52, 0],
  Chitin: [1.56, 0.005],
  Melanin: [1.8, 0.04],
  "Mother-of-pearl": [1.66, 0],
  "Titanium oxide": [2.45, 0],
  "Magnesium fluoride": [1.38, 0],
  Titanium: [2.6, 3.4],
  Silver: [0.13, 3.3],
};
const css = (v: readonly number[]): string => `rgb(${v.map((c) => Math.round(c)).join(", ")})`;
let slant = 0; // degrees, set with the pointer
let held = false;
let made = "";
let table: ImageData | null = null;
let small = new OffscreenCanvas(1, 1);
let box = { x: 0, y: 0, w: 1, h: 1 };
let strip = { x: 0, y: 0, w: 1, h: 1 };
let colours: [number, number, number][] = [];

function build(params: Params, times = 1): { layers: Layer[]; ground: Complex } {
  const a: Layer = { n: STUFF[String(params.first)] ?? STUFF.Glass!, d: num(params, "firstThick", 100) * times };
  const b: Layer = { n: STUFF[String(params.second)] ?? STUFF.Air!, d: num(params, "secondThick", 100) * times };
  const pairs = Math.round(num(params, "pairs", 1));
  const layers: Layer[] = [];
  for (let i = 0; i < pairs; i++) {
    layers.push(a);
    // The last film lies on the ground itself.
    if (i + 1 < pairs || params.lastGap === true) layers.push(b);
  }
  return { layers, ground: STUFF[String(params.ground)] ?? STUFF.Air! };
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const ui = Ui.begin(lab);
  const { ctx, u } = ui;
  const { layers, ground } = build(params);
  const key = JSON.stringify([params, lab.width]);
  if (!held) slant = 32 + 32 * Math.sin(lab.time * 0.5) * (params.swing === false ? 0 : 1) - (params.swing === false ? 32 : 0);
  if (key !== made) {
    made = key;
    // A map of colour: thickness across, slant upwards.
    const [w, h] = [96, 48];
    small = new OffscreenCanvas(w, h);
    const g = small.getContext("2d")!;
    table = g.createImageData(w, h);
    for (let i = 0; i < w; i++) {
      const p = build(params, (2 * (i + 0.5)) / w);
      for (let j = 0; j < h; j++) {
        const cosine = Math.cos((((h - j - 0.5) / h) * 85 * Math.PI) / 180);
        const c = onScreen(seen((l) => pile(p.layers, p.ground, l, cosine).back), num(params, "lamp", 1));
        table.data.set([...c.map(Math.round), 255], (j * w + i) * 4);
      }
    }
    g.putImageData(table, 0, 0);
    colours = Array.from({ length: 86 }, (_, d) => onScreen(seen((l) => pile(layers, ground, l, Math.cos((d * Math.PI) / 180)).back), num(params, "lamp", 1)));
  }
  const left = Math.min(236, ui.w * 0.37);
  const wave = Array.from({ length: 171 }, (_, i) => 380 + 2 * i);
  const cosine = Math.cos((slant * Math.PI) / 180);
  const now = wave.map((l) => pile(layers, ground, l, cosine).back);
  const straight = wave.map((l) => pile(layers, ground, l, 1).back);
  const top = Math.max(150, ui.h * 0.45);
  const cx = left + 20;
  ui.chart(cx, 10, ui.w - cx - 10, top, {
    title: "Sent back, by wavelength (nm)",
    series: [
      { name: "straight on", colour: C.dim, x: wave, y: straight, width: 1.5 },
      { name: `at ${slant.toFixed(0)}°`, colour: SERIES[0]!, x: wave, y: now, width: 2.5 },
    ],
    x: { min: 380, max: 720 },
    y: { min: 0, max: 1 },
  });
  // The light itself, under the axis.
  for (let i = 0; i < 68; i++) {
    ctx.fillStyle = css(onScreen(colourOf(382.5 + 5 * i), 0.6));
    ctx.fillRect((cx + 40 + ((ui.w - cx - 68) * i) / 68) * u, (10 + top - 5) * u, ((ui.w - cx - 68) / 68) * u + 1, 3 * u);
  }
  // Colour by thickness and slant.
  box = { x: cx, y: top + 36, w: ui.w - cx - 10, h: ui.h - top - 74 };
  ui.text("Colour, by thickness (across) and slant (upwards)", box.x, box.y - 8, { size: 11, bold: true });
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(small, box.x * u, box.y * u, box.w * u, box.h * u);
  ["0", "as set", "twice"].forEach((t, i) => ui.text(t, box.x + (i * box.w) / 2, box.y + box.h + 13, { size: 9.5, colour: C.dim, align: i === 0 ? "left" : i === 1 ? "center" : "right" }));
  const my = box.y + box.h * (1 - slant / 85);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.5 * u;
  ctx.beginPath();
  ctx.arc((box.x + box.w / 2) * u, my * u, 5 * u, 0, 7);
  ctx.stroke();

  // The pile, cut open, with light coming in at the slant.
  const colour = onScreen(seen((l) => pile(layers, ground, l, cosine).back), num(params, "lamp", 1));
  const under = ui.panel(10, 10, left, "Colour from Layers", `${layers.length} film${layers.length === 1 ? "" : "s"} on ${String(params.ground).toLowerCase()}`, [
    ["slant of the light", `${slant.toFixed(0)}°`],
    ["strongest at", `${wave[now.indexOf(Math.max(...now))]} nm`],
    ["sent back there", `${(100 * Math.max(...now)).toFixed(0)}%`],
  ]);
  ctx.fillStyle = css(colour);
  ctx.beginPath();
  ctx.roundRect(10 * u, (under + 8) * u, left * u, 34 * u, 6 * u);
  ctx.fill();
  strip = { x: 10, y: under + 48, w: left, h: 14 };
  colours.forEach((c, d) => {
    ctx.fillStyle = css(c);
    ctx.fillRect((strip.x + (d * strip.w) / 86) * u, strip.y * u, (strip.w / 86) * u + 1, strip.h * u);
  });
  ctx.strokeRect((strip.x + (slant * strip.w) / 86 - 1) * u, (strip.y - 2) * u, 3 * u, (strip.h + 4) * u);
  cut(ui, layers, 10, strip.y + 24, left, ui.h - strip.y - 50, colour);
  ui.hint("drag up and down over the map or along the strip: the slant of the light");
}
function cut(ui: Ui, layers: Layer[], x: number, y: number, w: number, h: number, colour: readonly number[]): void {
  if (h < 40) return;
  const { ctx, u } = ui;
  const air = h * 0.36;
  const deep = layers.reduce((s, l) => s + l.d, 0);
  const scale = Math.min((h * 0.54) / deep, 0.25);
  const tint = (n: Complex): string => {
    const t = clamp((n[0] - 1) / 1.5, 0, 1);
    return n[1] > 0.5 ? "#7d828c" : `rgb(${Math.round(34 + 90 * t)}, ${Math.round(42 + 120 * t)}, ${Math.round(58 + 150 * t)})`;
  };
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x * u, y * u, w * u, h * u, 6 * u);
  ctx.clip();
  ctx.fillStyle = "#222a3a";
  ctx.fillRect(x * u, y * u, w * u, h * u);
  let at = y + air;
  const s = Math.sin((slant * Math.PI) / 180);
  const mid = x + w * 0.42;
  ctx.strokeStyle = "#e8ecf5";
  ctx.lineWidth = 1.6 * u;
  const line = (x0: number, y0: number, x1: number, y1: number, alpha: number, c = "#ffffff"): void => {
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = c;
    ctx.beginPath();
    ctx.moveTo(x0 * u, y0 * u);
    ctx.lineTo(x1 * u, y1 * u);
    ctx.stroke();
    ctx.globalAlpha = 1;
  };
  layers.forEach((l) => {
    ctx.fillStyle = tint(l.n);
    ctx.fillRect(x * u, at * u, w * u, Math.max(l.d * scale, 0.6) * u);
    at += l.d * scale;
  });
  ctx.fillStyle = "#3a3f4b";
  ctx.fillRect(x * u, at * u, w * u, (y + h - at) * u);
  // The way in, and an echo from every boundary, bent as Snell has it.
  const t0 = Math.tan((slant * Math.PI) / 180);
  line(mid - t0 * air, y, mid, y + air, 0.9);
  let px = mid;
  let py = y + air;
  const back = css(colour);
  line(px, py, px + t0 * air, y, 0.9, back);
  layers.slice(0, 14).forEach((l, no) => {
    const k = Math.min(s / l.n[0], 0.97);
    const step = (l.d * scale * k) / Math.sqrt(1 - k * k);
    line(px, py, px + step, py + l.d * scale, 0.45);
    px += step;
    py += l.d * scale;
    // Its way back up mirrors the way down.
    let [ex, ey] = [px, py];
    for (let i = no; i >= 0; i--) {
      const q = layers[i]!;
      const kk = Math.min(s / q.n[0], 0.97);
      const back_ = (q.d * scale * kk) / Math.sqrt(1 - kk * kk);
      line(ex, ey, ex + back_, ey - q.d * scale, 0.18, back);
      ex += back_;
      ey -= q.d * scale;
    }
    line(ex, y + air, ex + t0 * air, y, 0.55, back);
  });
  ui.text(`${deep.toFixed(0)} nm`, x + w - 8, y + h - 8, { size: 9.5, colour: C.text, align: "right" });
  ctx.restore();
}
export function pointer(event: LabPointerEvent, lab: Lab): void {
  const u = lab.pixelRatio;
  const [x, y] = [event.x / u, event.y / u];
  if (event.kind === "up" || event.kind === "leave") held = event.kind === "up" ? held : false;
  const down = event.kind === "down" || (event.kind === "move" && (event.buttons & 1) === 1);
  if (!down) return;
  if (x > box.x - 10 && y > box.y - 6) {
    held = true;
    slant = clamp(85 * (1 - (y - box.y) / box.h), 0, 85);
  } else if (x < strip.x + strip.w + 6 && y > strip.y - 6 && y < strip.y + strip.h + 8) {
    held = true;
    slant = clamp(((x - strip.x) / strip.w) * 86, 0, 85);
  } else held = false;
}
