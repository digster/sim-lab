/// <reference path="../../../sdk/web/simlab.d.ts" />
// Casting: a mould full of molten metal, cut through the middle, freezing
// from its walls inwards. Metal shrinks as it freezes, so where it freezes
// last a hole is left, unless a feeder is there to top it up.

import { C, clamp, num, type Params, ramp, Ui } from "../shared/kit.ts";
import { glow } from "../shared/metal.ts";
import { ALLOYS, CHILL, H, HOLE, METAL, Mould, SAND, W } from "./mould.ts";
import { blank, type Pattern, pattern, thickest } from "./parts.ts";

let mould: Mould;
let drawing: Pattern = blank();
let made = "";
let edited = false;
let pools = 0;
let done = 0;
let last = -1;
const probes = { part: -1, feeder: -1 };
const track = { t: [] as number[], part: [] as number[], feeder: [] as number[] };
let canvas: OffscreenCanvas;
let picture: ImageData;
let place = { x: 0, y: 0, s: 1 };
let brush: { x: number; y: number } | null = null;
/** A grain of brightness for every square of sand. */
const grain = Float32Array.from({ length: W * H }, (_, i) => {
  const v = Math.sin(i * 12.9898 + Math.floor(i / W) * 78.233) * 43758.5453;
  return 0.88 + 0.24 * (v - Math.floor(v));
});

export function setup(): void {
  canvas = new OffscreenCanvas(W, H);
  picture = canvas.getContext("2d")!.createImageData(W, H);
}
function pour(params: Params): void {
  mould = new Mould(ALLOYS.find((a) => a.name === params.alloy) ?? ALLOYS[0]!);
  mould.kind.set(drawing.kind);
  mould.pour();
  probes.part = thickest(drawing, false);
  probes.feeder = thickest(drawing, true);
  track.t.length = track.part.length = track.feeder.length = 0;
  done = 0;
  last = -1;
}

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const key = JSON.stringify([params.part, params.feeder, params.chill, params.alloy]);
  if (key !== made) {
    // Your own drawing outlives a change of metal.
    if (!(edited && params.part === "Your own")) {
      drawing = pattern(String(params.part), params.feeder === true, params.chill === true);
      edited = false;
    }
    made = key;
    pour(params);
  }
  if (lab.delta > 0 && !brush) {
    if (mould.frozen() < 1) {
      mould.run(Math.round(num(params, "speed", 20)));
      pools = mould.feed();
      track.t.push(mould.time);
      track.part.push(probes.part >= 0 ? mould.hot[probes.part]! : 20);
      if (probes.feeder >= 0) track.feeder.push(mould.hot[probes.feeder]!);
    } else {
      done += lab.delta;
      if (last < 0) {
        for (let i = 0; i < mould.froze.length; i++) if (last < 0 || mould.froze[i]! > mould.froze[last]!) last = i;
      }
      if (done > 12 && !edited) pour(params);
    }
  }

  // The section, a dot to a square.
  const when = params.show === "When it froze" || (params.show === "Heat, then when it froze" && mould.frozen() >= 1);
  const latest = Math.max(1, ...track.t.slice(-1));
  const px = picture.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const o = ((H - 1 - y) * W + x) * 4;
      const k = mould.kind[i]!;
      const t = mould.hot[i]!;
      let c: readonly number[];
      if (k === METAL) {
        if (when) c = mould.wet[i]! > 0 ? [250, 250, 240] : contour(mould.froze[i]! / latest);
        else c = glow(20 + ((t - 20) / (mould.alloy.pour - 20)) * 1420);
      } else if (k === HOLE) c = [6, 7, 10];
      else {
        const hot = clamp((t - 60) / 700, 0, 1);
        const base = k === CHILL ? [92, 120, 150] : [104, 88, 66];
        const g = k === SAND ? grain[i]! : 1;
        c = [base[0]! * 0.62 * g + 130 * hot, base[1]! * 0.62 * g + 34 * hot, base[2]! * 0.62 * g];
      }
      px[o] = c[0]!;
      px[o + 1] = c[1]!;
      px[o + 2] = c[2]!;
      px[o + 3] = 255;
    }
  }
  const ui = Ui.begin(lab);
  const { ctx } = ui;
  const u = lab.pixelRatio;
  const strip = 108;
  const room = { w: ui.w - 20, h: ui.h - strip - 34 };
  const s = Math.min(room.w / W, room.h / H);
  place = { x: (ui.w - s * W) / 2, y: 10, s };
  canvas.getContext("2d")!.putImageData(picture, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(canvas, place.x * u, place.y * u, W * s * u, H * s * u);

  // The feeder's edge: what will be sawn off.
  ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
  ctx.lineWidth = u;
  ctx.setLineDash([3 * u, 3 * u]);
  ctx.beginPath();
  const X = (x: number): number => (place.x + x * s) * u;
  const Y = (y: number): number => (place.y + (H - y) * s) * u;
  for (let y = 1; y < H; y++) {
    for (let x = 1; x < W; x++) {
      const i = y * W + x;
      const metal = (j: number): boolean => drawing.kind[j] === METAL;
      if (metal(i) && metal(i - W) && drawing.feeder[i] !== drawing.feeder[i - W]) ctx.moveTo(X(x), Y(y)), ctx.lineTo(X(x + 1), Y(y));
      if (metal(i) && metal(i - 1) && drawing.feeder[i] !== drawing.feeder[i - 1]) ctx.moveTo(X(x), Y(y)), ctx.lineTo(X(x), Y(y + 1));
    }
  }
  ctx.stroke();
  ctx.setLineDash([]);
  if (last >= 0) {
    ctx.strokeStyle = C.warning;
    ctx.lineWidth = 1.5 * u;
    ctx.beginPath();
    ctx.arc(X((last % W) + 0.5), Y(Math.floor(last / W) + 0.5), 7 * u, 0, Math.PI * 2);
    ctx.stroke();
  }

  let holes = 0;
  let size = 0;
  for (let i = 0; i < drawing.kind.length; i++) {
    if (drawing.kind[i] !== METAL || drawing.feeder[i]) continue;
    size++;
    if (mould.kind[i] === HOLE) holes++;
  }
  const share = mould.frozen();
  const y = ui.h - strip - 14;
  const wide = Math.min(258, ui.w * 0.42);
  const hollow = size ? (holes / size) * 100 : 0;
  ui.panel(10, y, wide, "Casting", size === 0 ? "draw a hollow for the metal" : share < 1 ? `${(share * 100).toFixed(0)}% frozen, ${pools} pool${pools === 1 ? "" : "s"} of liquid left` : `frozen; ringed: what froze last`, [
    ["time", minutes(mould.time)],
    ["hole in the part", share < 1 && hollow === 0 ? "none so far" : `${hollow.toFixed(1)}% of it`],
    share >= 1 ? ["verdict", hollow < 0.15 ? "sound" : "scrap"] : ["poured at", `${mould.alloy.pour} °C`],
  ]);
  ui.chart(wide + 20, y, ui.w - wide - 30, strip, {
    title: "Temperature where each is thickest (°C)",
    series: [{ name: "part", colour: C.orange, x: track.t, y: track.part }, ...(probes.feeder >= 0 ? [{ name: "feeder", colour: C.blue, x: track.t, y: track.feeder }] : [])],
    x: { min: 0, max: Math.max(60, latest) },
    y: { min: Math.min(mould.alloy.ends * 0.9, ...track.part.slice(-1)), max: mould.alloy.pour * 1.02 },
    unit: "s",
  });
  ui.hint("drag to draw with the pencil you have chosen · R: pour again · C: clear");
}
const minutes = (t: number): string => (t < 100 ? `${t.toFixed(0)} s` : `${(t / 60).toFixed(1)} min`);
/** Freezing times in bands, with a thin dark line between them. */
function contour(t: number): number[] {
  const bands = 10;
  const c = ramp(clamp(Math.floor(t * bands) / (bands - 1), 0, 1));
  return t * bands - Math.floor(t * bands) < 0.1 ? c.map((v) => v * 0.7) : c;
}

export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (!mould || event.kind === "wheel") return;
  const u = lab.pixelRatio;
  const x = (event.x / u - place.x) / place.s;
  const y = H - (event.y / u - place.y) / place.s;
  if (event.kind === "up" || event.kind === "leave") {
    if (brush) pour(lab.params as Params);
    brush = null;
    return;
  }
  if (event.kind === "down") {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    brush = { x, y };
  }
  if (!brush) return;
  const pencil = String(lab.params.pencil);
  const what = pencil === "Sand" ? SAND : pencil === "Chill" ? CHILL : METAL;
  const r = num(lab.params as Params, "width", 5);
  const steps = Math.ceil(Math.hypot(x - brush.x, y - brush.y)) + 1;
  for (let q = 0; q <= steps; q++) {
    const cx = brush.x + ((x - brush.x) * q) / steps;
    const cy = brush.y + ((y - brush.y) * q) / steps;
    for (let j = Math.max(2, Math.floor(cy - r)); j <= Math.min(H - 1, cy + r); j++) {
      for (let i = Math.max(2, Math.floor(cx - r)); i <= Math.min(W - 3, cx + r); i++) {
        if (Math.hypot(i + 0.5 - cx, j + 0.5 - cy) > r) continue;
        const at = j * W + i;
        drawing.kind[at] = what;
        drawing.feeder[at] = pencil === "Feeder" ? 1 : 0;
        mould.kind[at] = what;
        mould.hot[at] = what === METAL ? mould.alloy.pour : 20;
        mould.wet[at] = what === METAL ? 1 : 0;
      }
    }
  }
  brush = { x, y };
  edited = true;
}
export function key(event: LabKeyEvent, lab: Lab): void {
  if (event.kind !== "down") return;
  if (event.code === "KeyR") pour(lab.params as Params);
  if (event.code === "KeyC") {
    drawing = blank();
    edited = true;
    pour(lab.params as Params);
  }
}
