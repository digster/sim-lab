/// <reference path="../../../sdk/web/simlab.d.ts" />
// The half car (model.ts) over the shared roads (../shared/road.ts): the
// car from the side with its movements magnified, traces of its pitch and
// its corners' accelerations over the last 4 s, its two body modes, and the
// measures so far. A run starts again when its road ends (its measures
// logged); R starts it again.

import { G, STEP } from "../shared/constants.ts";
import { Rms } from "../shared/quarter.ts";
import { type Road, roadFor } from "../shared/road.ts";
import { bodyModes, type HalfCar, make } from "./model.ts";

const MAGNIFY = 3;
const RADIUS = 0.31;
const C = {
  bg: "#11141a",
  panel: "rgba(16, 19, 26, 0.9)",
  text: "rgba(215, 220, 230, 0.92)",
  dim: "rgba(160, 168, 184, 0.8)",
  road: "#3a3f4a",
  grid: "rgba(255,255,255,0.07)",
  body: "#f2a65a",
  front: "#7aa2f7",
  rear: "#ff5d73",
  pitch: "#ffd166",
};

let car: HalfCar;
let road: Road;
let speed = 11;
let time = 0;
let built = "";
let pitch = new Rms();
let heave = new Rms();
let history: [number, number, number, number][] = [];

function build(lab: Lab): void {
  built = JSON.stringify(lab.params);
  speed = (typeof lab.params.speed === "number" ? lab.params.speed : 40) / 3.6;
  road = roadFor(lab.params.scene ?? "Bump", speed);
  car = make(lab.params);
  time = 0;
  pitch = new Rms();
  heave = new Rms();
  history = [];
}

function font(pr: number, size: number, weight = ""): string {
  return `${weight} ${Math.round(size * pr)}px -apple-system, system-ui, sans-serif`.trim();
}

export function setup(lab: Lab): void {
  build(lab);
}

export function draw(lab: Lab): void {
  if (JSON.stringify(lab.params) !== built) build(lab);
  if (time > road.duration(speed) + 1) {
    console.log(`Half car, ${road.name.toLowerCase()} at ${Math.round(speed * 3.6)} km/h: pitch rate ${((pitch.value * 180) / Math.PI).toFixed(2)}°/s RMS, body ${heave.value.toFixed(2)} m/s² RMS`);
    build(lab);
  }
  const L = car.wheelbase;
  const steps = Math.max(1, Math.round(Math.min(lab.delta, 0.05) / STEP));
  for (let i = 0; i < steps; i++) {
    time += STEP;
    const x = speed * time;
    car.step(STEP, road.height(x), road.height(x - L));
    pitch.add(car.s[3]!, STEP);
    heave.add(car.accel, STEP);
  }
  history.push([time, car.s[2]!, car.frontAccel / G, car.rearAccel / G]);
  while (history.length > 0 && history[0]![0] < time - 4) history.shift();

  const ctx = lab.ctx;
  const pr = lab.pixelRatio;
  const W = lab.width;
  const H = lab.height;
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  // The panels take the top 200 px; the side view, 9 m of road across,
  // what is left below them.
  const m = 12 * pr;
  const thH = 200 * pr;
  const scale = Math.min(W / 9, (H - thH - 2 * m) / 2.7);
  const at = speed * time;
  const frontX = W * 0.62;
  const base = H - 0.45 * scale;
  const toX = (x: number): number => frontX + (x - at) * scale;
  ctx.fillStyle = C.road;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let px = 0; px <= W; px += 3 * pr) ctx.lineTo(px, base - MAGNIFY * road.height(at + (px - frontX) / scale) * scale);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = C.grid;
  ctx.lineWidth = pr;
  ctx.beginPath();
  for (let x = Math.floor(at - 7); x < at + 4; x++) {
    ctx.moveTo(toX(x), base + 8 * pr);
    ctx.lineTo(toX(x), H);
  }
  ctx.stroke();
  const p = car.p;
  const [z, , th, , zf, , zr] = car.s as [number, number, number, number, number, number, number, number];
  const rearX = toX(at - L);
  const hubF = base - (RADIUS + MAGNIFY * zf) * scale;
  const hubR = base - (RADIUS + MAGNIFY * zr) * scale;
  // The body's underside at each axle (0.45 m above the hub when still), pitched.
  const sillF = base - (RADIUS + 0.45 + MAGNIFY * (z + p.a * th)) * scale;
  const sillR = base - (RADIUS + 0.45 + MAGNIFY * (z - p.b * th)) * scale;
  for (const [x, hub, sill] of [
    [frontX, hubF, sillF],
    [rearX, hubR, sillR],
  ] as const) {
    ctx.fillStyle = "#0d0f13";
    ctx.strokeStyle = "#5a6070";
    ctx.lineWidth = 2 * pr;
    ctx.beginPath();
    ctx.arc(x, hub, RADIUS * scale, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "#c8ccd6";
    ctx.lineWidth = 1.5 * pr;
    ctx.beginPath();
    for (let i = 0; i <= 12; i++) {
      const y = hub + ((sill - hub) * i) / 12;
      const xx = i === 0 || i === 12 ? x - 0.1 * scale : x - 0.1 * scale + (i % 2 ? -1 : 1) * 0.05 * scale;
      if (i === 0) ctx.moveTo(xx, y);
      else ctx.lineTo(xx, y);
    }
    ctx.stroke();
    ctx.fillStyle = "#3d4250";
    ctx.fillRect(x + 0.06 * scale, (hub + sill) / 2, 0.07 * scale, hub - (hub + sill) / 2);
  }
  // The body: a slab from 0.9 m ahead of the front axle to 0.9 m behind the
  // rear, its underside through the two sills.
  const slope = (sillF - sillR) / (frontX - rearX);
  const yAt = (x: number): number => sillF + (x - frontX) * slope;
  const nose = frontX + 0.9 * scale;
  const tail = rearX - 0.9 * scale;
  const tall = 0.75 * scale;
  ctx.fillStyle = C.body;
  ctx.globalAlpha = 0.9;
  ctx.beginPath();
  ctx.moveTo(tail, yAt(tail));
  ctx.lineTo(nose, yAt(nose));
  ctx.lineTo(nose, yAt(nose) - tall * 0.6);
  ctx.lineTo(frontX - 0.3 * scale, yAt(frontX - 0.3 * scale) - tall);
  ctx.lineTo(rearX + 0.2 * scale, yAt(rearX + 0.2 * scale) - tall);
  ctx.lineTo(tail, yAt(tail) - tall * 0.7);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
  // The centre of gravity.
  const cgX = frontX - p.a * scale;
  ctx.fillStyle = "#0d0f13";
  ctx.beginPath();
  ctx.arc(cgX, yAt(cgX) - 0.3 * scale, 0.07 * scale, 0, 2 * Math.PI);
  ctx.fill();

  // Traces: pitch (±1°) and the corners' accelerations (±1 g), last 4 s.
  const tw = W * 0.5;
  const th0 = m;
  ctx.fillStyle = C.panel;
  ctx.fillRect(m, th0, tw, thH);
  ctx.fillStyle = C.text;
  ctx.font = font(pr, 11, "600");
  ctx.fillText("The last 4 s", m + 10 * pr, th0 + 17 * pr);
  ctx.font = font(pr, 9);
  const legend: [string, string][] = [
    ["pitch (±1°)", C.pitch],
    ["front corner (±1 g)", C.front],
    ["rear corner", C.rear],
  ];
  let lx = m + 90 * pr;
  for (const [t, c] of legend) {
    ctx.fillStyle = c;
    ctx.fillText(t, lx, th0 + 17 * pr);
    lx += ctx.measureText(t).width + 10 * pr;
  }
  const gx = m + 10 * pr;
  const gw = tw - 20 * pr;
  const mid = th0 + thH / 2 + 8 * pr;
  const half = thH / 2 - 22 * pr;
  ctx.strokeStyle = C.grid;
  ctx.lineWidth = pr;
  ctx.beginPath();
  ctx.moveTo(gx, mid);
  ctx.lineTo(gx + gw, mid);
  ctx.stroke();
  const t1 = history.length > 0 ? history[history.length - 1]![0] : 0;
  const trace = (k: 1 | 2 | 3, colour: string, gain: number): void => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1.5 * pr;
    ctx.beginPath();
    history.forEach((row, i) => {
      const x = gx + ((row[0] - (t1 - 4)) / 4) * gw;
      const y = mid - Math.max(-1, Math.min(1, row[k] * gain)) * half;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  };
  trace(2, C.front, 1);
  trace(3, C.rear, 1);
  trace(1, C.pitch, 180 / Math.PI);

  // The modes and measures.
  const iw = W - tw - 3 * m;
  const ix = tw + 2 * m;
  ctx.fillStyle = C.panel;
  ctx.fillRect(ix, th0, iw, thH);
  ctx.fillStyle = C.text;
  ctx.font = font(pr, 11, "600");
  ctx.fillText(`Half car: ${road.name.toLowerCase()} at ${Math.round(speed * 3.6)} km/h`, ix + 10 * pr, th0 + 17 * pr);
  ctx.font = font(pr, 10);
  const front = Math.sqrt(p.kf / ((p.mass * p.b) / L)) / (2 * Math.PI);
  const rear = Math.sqrt(p.kr / ((p.mass * p.a) / L)) / (2 * Math.PI);
  const modes = bodyModes(p).map((mode) => {
    const where = !Number.isFinite(mode.node) || Math.abs(mode.node) > 6 ? "bounce" : mode.node > 0 ? `node ${mode.node.toFixed(2)} m ahead` : `node ${(-mode.node).toFixed(2)} m behind`;
    return `${mode.frequency.toFixed(2)} Hz, ${where}`;
  });
  const lines: [string, string][] = [
    ["ride frequencies", `front ${front.toFixed(2)}, rear ${rear.toFixed(2)} Hz${front < rear ? " (Olley)" : front > rear ? " (rear softer)" : ""}`],
    ["body mode 1", modes[0]!],
    ["body mode 2", modes[1]!],
    ["dynamic index", (p.inertia / (p.mass * p.a * p.b)).toFixed(2)],
    ["rear wheel follows", `${(L / speed).toFixed(2)} s later`],
    ["pitch rate", `${((pitch.value * 180) / Math.PI).toFixed(2)}°/s RMS`],
    ["body", `${heave.value.toFixed(2)} m/s² RMS`],
  ];
  lines.forEach(([k, v], i) => {
    const y = th0 + (38 + i * 16) * pr;
    ctx.fillStyle = C.dim;
    ctx.fillText(k, ix + 10 * pr, y);
    ctx.fillStyle = C.text;
    ctx.fillText(v, ix + 120 * pr, y, iw - 130 * pr);
  });
  ctx.fillStyle = C.dim;
  ctx.fillText(`movements drawn ×${MAGNIFY}; ${time.toFixed(1)} s`, ix + 10 * pr, th0 + thH - 8 * pr);
}

export function key(event: LabKeyEvent, lab: Lab): void {
  if (event.kind === "down" && event.code === "KeyR") build(lab);
}
