/// <reference path="../../../sdk/web/simlab.d.ts" />
// A swarm of double pendulums released a hair apart (pendulum.ts). Drawn
// as light added up in a buffer (at CSS-pixel resolution, scaled up): each pendulum has its own hue, so while
// they move together the swarm is a single white pendulum, and when they
// part it fans out into a rainbow. The lower bobs leave fading trails. The
// inset plots log₁₀ of the swarm's spread against time: a straight rising
// line is exponential divergence, and its slope (fitted, and printed) is
// the largest Lyapunov exponent. Click within reach of the pivot to drop
// the swarm from there.

import { reach, Swarm } from "./pendulum.ts";

const STEP = 1 / 600; // seconds per RK4 step
const FRAME = 1 / 60; // simulated seconds per frame at time scale 1

let swarm: Swarm;
let built = "";
let start: [number, number] | null = null; // from a click, overriding the angles
let time = 0;
let initialSpread = 0;
/** (t, log₁₀ spread) samples for the inset and the fit. */
let history: [number, number][] = [];
let exponent: number | null = null;
let logged = false;
let trail = new Float32Array(0);
/** Each lower bob's last position on screen, for its trail. */
let previous = new Float32Array(0);
let light = new Float32Array(0);
let image: ImageData;
/** The light is drawn at CSS-pixel resolution (a quarter of a Retina
 * canvas's pixels) into this canvas, then scaled up onto the pane: the
 * per-pixel loops below were too slow at full resolution in WebKit. */
let small: OffscreenCanvas;
let smallCtx: OffscreenCanvasRenderingContext2D;
/** 1 − e^(−light) as display values (0..255 above the background),
 * tabulated: light 0 to 8 in 1/256 steps. */
const TONE = new Uint8ClampedArray(2048).map((_, i) => 255 * (1 - Math.exp(-i / 256)));

function hue(t: number): [number, number, number] {
  // A rainbow that keeps roughly even brightness.
  const r = 0.5 + 0.5 * Math.cos(2 * Math.PI * (t + 0.0));
  const g = 0.5 + 0.5 * Math.cos(2 * Math.PI * (t + 0.67));
  const b = 0.5 + 0.5 * Math.cos(2 * Math.PI * (t + 0.33));
  return [r, g, b];
}

function build(lab: Lab): void {
  const p = lab.params;
  const n = Math.round(Number(p.pendulums ?? 600));
  const spread = 10 ** Number(p.spread ?? -6);
  const [t1, t2] = start ?? [(Number(p.angle1 ?? 170) * Math.PI) / 180, (Number(p.angle2 ?? 170) * Math.PI) / 180];
  swarm = new Swarm(n, t1, t2, spread);
  time = 0;
  initialSpread = swarm.spread();
  history = [];
  exponent = null;
  logged = false;
  trail.fill(0);
  previous = new Float32Array(n * 2).fill(NaN);
}

function key(lab: Lab): string {
  const p = lab.params;
  return JSON.stringify([p.pendulums, p.spread, p.angle1, p.angle2, start]);
}

/**
 * The exponent: the slope of ln(spread) against time over the growth phase,
 * from when the spread is 100 times its start until it reaches 0.1 (after
 * that it saturates: pendulums cannot be further apart than all the way
 * round).
 */
function fit(): number | null {
  const low = Math.log10(initialSpread * 100);
  const high = Math.log10(0.1);
  const pts = history.filter(([, l]) => l >= low && l <= high);
  if (pts.length < 10) return null;
  let st = 0, sl = 0, stt = 0, stl = 0;
  for (const [t, l] of pts) {
    st += t;
    sl += l;
    stt += t * t;
    stl += t * l;
  }
  const n = pts.length;
  const slope = (n * stl - st * sl) / (n * stt - st * st);
  return slope * Math.LN10; // per second, natural log
}

export function setup(lab: Lab): void {
  build(lab);
  built = key(lab);
}

export function draw(lab: Lab): void {
  if (key(lab) !== built) {
    build(lab);
    built = key(lab);
  }
  const p = lab.params;
  const pr = lab.pixelRatio;
  const w = Math.max(1, Math.round(lab.width / pr));
  const h = Math.max(1, Math.round(lab.height / pr));
  if (trail.length !== w * h * 3) {
    trail = new Float32Array(w * h * 3);
    light = new Float32Array(w * h * 3);
    small = new OffscreenCanvas(w, h);
    smallCtx = small.getContext("2d")!;
    image = smallCtx.createImageData(w, h);
    previous.fill(NaN);
  }

  // Step: a fixed amount of simulated time per frame.
  const steps = Math.round((Number(p.timescale ?? 1) * FRAME) / STEP);
  for (let s = 0; s < steps; s++) swarm.step(STEP);
  time += steps * STEP;
  const spread = Math.max(swarm.spread(), 1e-300);
  history.push([time, Math.log10(spread)]);
  if (history.length > 6000) history.shift();
  // The fit so far, shown live; logged once, when the growth phase is over.
  exponent = fit();
  if (exponent !== null && !logged && spread >= 0.1) {
    logged = true;
    console.log(`double pendulum: the spread grew as e^(λt), λ ≈ ${exponent.toFixed(2)} per second (fitted from 100× the start to 0.1)`);
  }

  // Where things go on screen: pivot a little above the middle, 1 m =
  // 0.22 of the shorter side.
  const scale = 0.22 * Math.min(w, h);
  const px = w / 2;
  const py = h * 0.46;
  const n = swarm.n;
  const s = swarm.state;
  const strength = 1.6 / Math.sqrt(n);

  light.fill(0);
  /** Adds light along a line, one pixel per step. */
  const line = (buffer: Float32Array, x0: number, y0: number, x1: number, y1: number, c: [number, number, number], k: number): void => {
    const steps = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1));
    const r = c[0] * k, g = c[1] * k, b = c[2] * k;
    for (let i = 0; i <= steps; i++) {
      const xx = Math.round(x0 + ((x1 - x0) * i) / steps);
      const yy = Math.round(y0 + ((y1 - y0) * i) / steps);
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const o = (yy * w + xx) * 3;
      buffer[o] = buffer[o]! + r;
      buffer[o + 1] = buffer[o + 1]! + g;
      buffer[o + 2] = buffer[o + 2]! + b;
    }
  };
  for (let i = 0; i < n; i++) {
    const c = hue(i / n);
    const t1 = s[i * 4]!;
    const t2 = s[i * 4 + 1]!;
    const x1 = px + Math.sin(t1) * scale;
    const y1 = py + Math.cos(t1) * scale;
    const x2 = x1 + Math.sin(t2) * scale;
    const y2 = y1 + Math.cos(t2) * scale;
    line(light, px, py, x1, y1, c, strength * 0.6);
    line(light, x1, y1, x2, y2, c, strength * 0.6);
    // The trail: a line from where the bob was last frame.
    const lx = previous[i * 2]!;
    const ly = previous[i * 2 + 1]!;
    if (Number.isNaN(lx)) line(trail, x2, y2, x2, y2, c, strength * 0.2);
    else line(trail, lx, ly, x2, y2, c, strength * 0.2);
    previous[i * 2] = x2;
    previous[i * 2 + 1] = y2;
  }

  // Tone map trails plus arms (from the table), and fade the trails for
  // the next frame in the same pass.
  const fade = Number(p.trails ?? 0.92);
  const data = image.data;
  const tone = (v: number): number => TONE[Math.min(2047, (v * 256) | 0)]!;
  for (let i = 0, o = 0; i < w * h; i++, o += 3) {
    const r = trail[o]!, g = trail[o + 1]!, b = trail[o + 2]!;
    data[i * 4] = tone(r + light[o]!) + 14;
    data[i * 4 + 1] = tone(g + light[o + 1]!) + 15;
    data[i * 4 + 2] = tone(b + light[o + 2]!) + 19;
    data[i * 4 + 3] = 255;
    trail[o] = r * fade;
    trail[o + 1] = g * fade;
    trail[o + 2] = b * fade;
  }

  // The inset: log₁₀ spread against time, from 10⁻¹² to 10¹, over the
  // last 30 seconds.
  const iw = Math.round(w * 0.3);
  const ih = Math.round(h * 0.22);
  const ix0 = 16;
  const iy0 = h - ih - 16;
  const plot = (x: number, y: number, r: number, g: number, b: number): void => {
    const xx = Math.round(x);
    const yy = Math.round(y);
    if (xx < 0 || yy < 0 || xx >= w || yy >= h) return;
    const o = (yy * w + xx) * 4;
    data[o] = r;
    data[o + 1] = g;
    data[o + 2] = b;
  };
  for (let x = 0; x <= iw; x++) plot(ix0 + x, iy0 + ih, 90, 96, 110);
  for (let y = 0; y <= ih; y++) plot(ix0, iy0 + y, 90, 96, 110);
  const span = 30;
  const t0 = Math.max(0, time - span);
  const toY = (l: number): number => iy0 + ih - ((Math.max(-12, Math.min(1, l)) + 12) / 13) * ih;
  for (let d = -12; d <= 0; d += 3) for (let x = 0; x < iw; x += 4) plot(ix0 + x, toY(d), 45, 50, 60);
  let last: [number, number] | null = null;
  for (const [t, l] of history) {
    if (t < t0) continue;
    const x = ix0 + ((t - t0) / span) * iw;
    const y = toY(l);
    if (last) {
      const k = Math.max(Math.abs(x - last[0]), Math.abs(y - last[1]), 1);
      for (let j = 0; j <= k; j++) plot(last[0] + ((x - last[0]) * j) / k, last[1] + ((y - last[1]) * j) / k, 255, 225, 150);
    }
    last = [x, y];
  }
  smallCtx.putImageData(image, 0, 0);
  const ctx = lab.ctx;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(small, 0, 0, lab.width, lab.height);
  // Text at the pane's full resolution, so it stays sharp.
  ctx.fillStyle = "rgba(200, 205, 215, 0.85)";
  ctx.font = `${Math.round(11 * pr)}px -apple-system, system-ui, sans-serif`;
  ctx.fillText("log₁₀ of the spread, last 30 s (lines at 1, 10⁻³ … 10⁻¹²)", ix0 * pr, (iy0 - 6) * pr);
  ctx.font = `${Math.round(13 * pr)}px -apple-system, system-ui, sans-serif`;
  ctx.fillText(`t = ${time.toFixed(1)} s`, 16 * pr, 24 * pr);
  if (exponent !== null) {
    // Until the spread reaches 0.1 the fit covers only part of the growth.
    const text = logged
      ? `spread grew as e^(λt), λ ≈ ${exponent.toFixed(2)} per second`
      : `spread growing: λ ≈ ${exponent.toFixed(2)} per second so far`;
    ctx.fillText(text, 16 * pr, 44 * pr);
  }
}

export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (event.kind !== "down") return;
  // The click, in metres from the pivot (y up).
  const scale = 0.22 * Math.min(lab.width, lab.height);
  const angles = reach((event.x - lab.width / 2) / scale, -(event.y - lab.height * 0.46) / scale);
  if (angles) start = angles;
}
