/// <reference path="../../../sdk/web/simlab.d.ts" />
// Wave Function Collapse: a small picture on the left, which you can draw on,
// and a large one in its manner, settled place by place.

import { C, num, type Params, Ui } from "../shared/kit.ts";
import { learn, PATCH, type Patches, type Sample, SAMPLES, Wave } from "./wfc.ts";

let wave: Wave | null = null;
let patches: Patches | null = null;
let sample: Sample = SAMPLES.Rooms!.sample;
let colours: number[][] = SAMPLES.Rooms!.colours;
let taken = "";
let made = "";
let owed = 0;
let tries = 0;
let seed = 1;
let rest = 0;
let paint = 1;
let canvas = new OffscreenCanvas(1, 1);
const boxes = { sample: { x: 0, y: 0, s: 1 }, out: { x: 0, y: 0, s: 1 }, palette: { x: 0, y: 0, s: 1 } };
let drawing: "sample" | "out" | null = null;
/** Colours the hand has asked for in the large picture, kept over new tries. */
const asked = new Map<number, number>();

function begin(params: Params): void {
  const w = Math.round(num(params, "wide", 56));
  const h = Math.max(8, Math.floor(w * tall));
  patches = learn(sample);
  wave = new Wave(patches, w, h, params.loops === true, seed * 7919 + tries);
  if (params.sample === "Flowers" && !changed) for (let x = 0; x < w; x++) if (wave.state === "going") wave.insist((h - 1) * w + x, 3);
  for (const [c, colour] of asked) if (c < w * h && wave.state === "going") wave.insist(c, colour);
  rest = 0;
}
let changed = false;
/** Height of the space there is for the picture, against its width. */
let tall = 0.66;
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const u0 = lab.pixelRatio;
  tall = Math.min(1.2, Math.max(0.4, (lab.height / u0 - 36) / (lab.width / u0 - Math.min(220, (lab.width / u0) * 0.34) - 30)));
  const name = String(params.sample);
  if (name !== taken) {
    taken = name;
    const s = SAMPLES[name] ?? SAMPLES.Rooms!;
    sample = { ...s.sample, at: s.sample.at.slice() };
    colours = s.colours;
    changed = false;
    asked.clear();
    made = "";
  }
  const key = JSON.stringify([params.wide, params.loops, params.seed]);
  if (key !== made) {
    made = key;
    seed = Math.round(num(params, "seed", 1));
    tries = 0;
    begin(params);
  }
  const w = wave!;
  if (lab.delta > 0 && drawing !== "sample") {
    if (w.state === "going") {
      owed += Math.min(lab.delta, 0.05) * num(params, "speed", 240);
      const until = performance.now() + 20;
      while (owed >= 1 && w.state === "going" && performance.now() < until) {
        owed--;
        w.step();
      }
      owed = Math.min(owed, 30);
    } else {
      rest += lab.delta;
      // Stuck: another try, after a moment to see where. Done: another picture, if asked for.
      if (w.state === "stuck" ? rest > 0.5 : params.again === true && rest > 4) {
        tries = w.state === "stuck" ? tries + 1 : 0;
        if (w.state === "done") seed++;
        begin(params);
      }
    }
  }
  const { w: W, h: H } = wave!;
  if (canvas.width !== W || canvas.height !== H) canvas = new OffscreenCanvas(W, H);
  const g = canvas.getContext("2d")!;
  const image = g.createImageData(W, H);
  const show = String(params.show);
  const most = Math.log(patches!.list.length);
  for (let c = 0; c < W * H; c++) {
    let v: number[];
    if (wave!.left[c] === 0) v = [255, 40, 110];
    else if (show === "Doubt") {
      const d = wave!.left[c] === 1 ? 0 : Math.log(wave!.left[c]!) / most;
      v = [24 + 210 * d, 30 + 120 * d * d, 60 + 60 * (1 - d) * d];
    } else v = wave!.mix(c, colours);
    image.data.set([v[0]!, v[1]!, v[2]!, 255], c * 4);
  }
  g.putImageData(image, 0, 0);

  const ui = Ui.begin(lab);
  const { ctx, u } = ui;
  const side = Math.min(220, ui.w * 0.34);
  const s = Math.min((ui.w - side - 30) / W, (ui.h - 36) / H);
  boxes.out = { x: side + 20 + (ui.w - side - 30 - s * W) / 2, y: 10, s };
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(canvas, boxes.out.x * u, boxes.out.y * u, W * s * u, H * s * u);
  for (const c of asked.keys()) {
    ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
    ctx.lineWidth = u;
    ctx.strokeRect((boxes.out.x + (c % W) * s) * u, (boxes.out.y + Math.floor(c / W) * s) * u, s * u, s * u);
  }
  const settled = wave!.left.reduce((a, v) => a + (v === 1 ? 1 : 0), 0);
  const under = ui.panel(10, 10, side, "Wave Function Collapse", wave!.state === "done" ? "settled" : wave!.state === "stuck" ? "a place with nothing left: start over" : `${((100 * settled) / (W * H)).toFixed(0)}% settled`, [
    [`patches of ${PATCH} × ${PATCH}`, `${patches!.list.length}`],
    ["places chosen", `${wave!.settled} of ${W * H}`],
    ["tries", `${tries + 1}`],
  ]);
  // The sample, and the colours to draw it with.
  ui.text("sample: draw on it", 14, under + 20, { size: 10.5, colour: C.dim });
  const t = Math.min(side / sample.w, (ui.h - under - 90) / sample.h);
  boxes.sample = { x: 10, y: under + 28, s: t };
  sample.at.forEach((c, i) => {
    const v = colours[c]!;
    ctx.fillStyle = `rgb(${v[0]}, ${v[1]}, ${v[2]})`;
    ctx.fillRect((10 + (i % sample.w) * t) * u, (under + 28 + Math.floor(i / sample.w) * t) * u, t * u + 0.6, t * u + 0.6);
  });
  const py = under + 28 + sample.h * t + 8;
  const ps = Math.min(26, side / colours.length - 4);
  boxes.palette = { x: 10, y: py, s: ps };
  colours.forEach((v, i) => {
    ctx.fillStyle = `rgb(${v[0]}, ${v[1]}, ${v[2]})`;
    ctx.fillRect((10 + i * (ps + 4)) * u, py * u, ps * u, ps * u);
    if (i === paint) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2 * u;
      ctx.strokeRect((10 + i * (ps + 4)) * u, py * u, ps * u, ps * u);
    }
  });
  ui.hint("draw on the sample or ask for colours in the picture · C: ask for nothing · R: another");
}
export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (!wave || event.kind === "wheel") return;
  const u = lab.pixelRatio;
  const [x, y] = [event.x / u, event.y / u];
  const params = lab.params as Params;
  if (event.kind === "up" || event.kind === "leave") {
    if (drawing === "sample") {
      tries = 0;
      begin(params);
    }
    drawing = null;
    return;
  }
  const at = (b: { x: number; y: number; s: number }): [number, number] => [Math.floor((x - b.x) / b.s), Math.floor((y - b.y) / b.s)];
  if (event.kind === "down") {
    const p = boxes.palette;
    if (y >= p.y && y < p.y + p.s) {
      const i = Math.floor((x - p.x) / (p.s + 4));
      if (i >= 0 && i < colours.length) paint = i;
      return;
    }
    const [i, j] = at(boxes.sample);
    const [a, b] = at(boxes.out);
    drawing = i >= 0 && j >= 0 && i < sample.w && j < sample.h ? "sample" : a >= 0 && b >= 0 && a < wave.w && b < wave.h ? "out" : null;
  }
  if (drawing === "sample") {
    const [i, j] = at(boxes.sample);
    if (i >= 0 && j >= 0 && i < sample.w && j < sample.h) {
      sample.at[j * sample.w + i] = paint;
      changed = true;
    }
  } else if (drawing === "out") {
    const [a, b] = at(boxes.out);
    if (a < 0 || b < 0 || a >= wave.w || b >= wave.h) return;
    const c = b * wave.w + a;
    if (asked.get(c) === paint) return;
    asked.set(c, paint);
    if (wave.state === "going" && wave.insist(c, paint)) return;
    // It is settled otherwise already: begin again with that asked for.
    tries = 0;
    begin(params);
  }
}
export function key(event: LabKeyEvent, lab: Lab): void {
  if (event.kind !== "down") return;
  if (event.code === "KeyC") asked.clear();
  if (event.code === "KeyR" || event.code === "KeyC") {
    seed++;
    tries = 0;
    begin(lab.params as Params);
  }
}
