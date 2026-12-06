/// <reference path="../../../sdk/web/simlab.d.ts" />
// LuGre's two scenes beyond the rig, each a race between two identical cars
// with their wheels locked: one held by LuGre's bristles (model.ts), one by
// a plain slip formula (the Magic Formula of the sliding speed over a floor,
// `slipFormulaFriction`), the way a simple simulation would do it.
//
// - Parked on a slope: LuGre holds the car still on its bristles' twist; the
//   slip formula can only push back while the car moves, so it creeps.
// - Towed with locked wheels: a truck pulls the car through an elastic rope
//   at walking pace. LuGre sticks until the rope's pull reaches static
//   friction, lurches forward as friction drops with speed, sticks again:
//   stick-slip, and a sawtooth in the rope's force. The slip formula slides
//   smoothly at the truck's speed.
//
// One metre of road is drawn at the same scale in both lanes. Time runs four
// times faster than real time, so the creep shows.

import { Bristles, type Friction, slipFormulaFriction } from "./model.ts";
import type { Surface } from "../shared/tyre.ts";

const G = 9.81;
/** The car (kg), its length (m) and its wheels' radius (m). */
export const MASS = 1400;
const LENGTH = 4.4;
const WHEEL = 0.31;
/** Simulated seconds per real second. */
export const SPEEDUP = 4;
/** Rope: stiffness (N/m) and slack length (m). */
export const ROPE = { stiffness: 30000, length: 6.5 };

/** One car along its road: position and speed (m, m/s; + down the slope or towards the truck). */
export interface Car {
  x: number;
  v: number;
  /** The friction force on it (N, + along x). */
  friction: number;
}

function car(): Car {
  return { x: 0, v: 0, friction: 0 };
}

/** LuGre's friction on a car sliding at v (bristles step), per the normal load. */
function lugreFriction(b: Bristles, f: Friction, v: number, dt: number): number {
  // The tread slides over the road at v, so w = −v: friction opposes it.
  return b.step(f, -v, 0, 0, dt)[0];
}

export class SlopeScene {
  time = 0;
  lugre = car();
  formula = car();
  private bristles = new Bristles();

  /** Advances both cars by dt on a slope of `percent` (rise per 100 m). */
  step(dt: number, percent: number, s: Surface, f: Friction): void {
    const theta = Math.atan(percent / 100);
    const normal = MASS * G * Math.cos(theta);
    const pull = MASS * G * Math.sin(theta);
    const l = this.lugre;
    l.friction = normal * lugreFriction(this.bristles, f, l.v, dt);
    l.v += (dt * (pull + l.friction)) / MASS;
    l.x += l.v * dt;
    const m = this.formula;
    m.friction = -normal * slipFormulaFriction(s, m.v);
    m.v += (dt * (pull + m.friction)) / MASS;
    m.x += m.v * dt;
    this.time += dt;
  }
}

export class TowScene {
  time = 0;
  /** The truck's rear (m): it starts with the rope just slack. */
  truck = 3.8 + ROPE.length;
  lugre = car();
  formula = car();
  /** Rope force for each car (N). */
  ropeLugre = 0;
  ropeFormula = 0;
  /** [time, rope force LuGre, rope force slip formula], for the plot. */
  history: [number, number, number][] = [];
  private bristles = new Bristles();

  step(dt: number, speed: number, s: Surface, f: Friction): void {
    this.truck += speed * dt;
    const normal = MASS * G;
    // The rope runs from the car's front bumper (3.8 m ahead of its rear wheel) to the truck.
    const rope = (c: Car): number => ROPE.stiffness * Math.max(0, this.truck - c.x - 3.8 - ROPE.length);
    const l = this.lugre;
    this.ropeLugre = rope(l);
    l.friction = normal * lugreFriction(this.bristles, f, l.v, dt);
    l.v += (dt * (this.ropeLugre + l.friction)) / MASS;
    l.x += l.v * dt;
    const m = this.formula;
    this.ropeFormula = rope(m);
    m.friction = -normal * slipFormulaFriction(s, m.v);
    m.v += (dt * (this.ropeFormula + m.friction)) / MASS;
    m.x += m.v * dt;
    this.time += dt;
  }

  /** Records a point for the plot (once a frame). */
  record(): void {
    this.history.push([this.time, this.ropeLugre, this.ropeFormula]);
    while (this.history.length > 0 && this.history[0]![0] < this.time - 40) this.history.shift();
  }
}

const C = {
  background: "#0f1117",
  panel: "#151922",
  road: "#3a4254",
  car: "#5b8def",
  carFormula: "#f2a65a",
  wheel: "#1c2029",
  text: "rgba(205, 210, 222, 0.9)",
  dim: "rgba(160, 168, 184, 0.75)",
  trail: "#ff8c42",
  rope: "#c9b38a",
  truck: "#7d8597",
};

function font(pr: number, size: number, weight = ""): string {
  return `${weight} ${Math.round(size * pr)}px -apple-system, system-ui, sans-serif`.trim();
}

/** A car seen from the side, its rear wheel's contact at (x, y) on a road at angle θ (screen, y down). */
function drawCar(ctx: OffscreenCanvasRenderingContext2D, x: number, y: number, theta: number, scale: number, colour: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(theta);
  const l = LENGTH * scale;
  const r = WHEEL * scale;
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.roundRect(-0.6 * scale, -r - 0.95 * scale, l, 0.75 * scale, 0.18 * scale);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(0.6 * scale, -r - 1.45 * scale, 2.3 * scale, 0.6 * scale, 0.25 * scale);
  ctx.fill();
  ctx.fillStyle = C.wheel;
  for (const wx of [0, 2.65]) {
    ctx.beginPath();
    ctx.arc(wx * scale, -r, r, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.restore();
}

function lanes(lab: Lab): { pr: number; m: number; laneH: number } {
  const pr = lab.pixelRatio;
  return { pr, m: 14 * pr, laneH: (lab.height - 3 * 14 * pr) / 2 };
}

export function drawSlope(lab: Lab, scene: SlopeScene, percent: number): void {
  const ctx = lab.ctx;
  const { pr, m, laneH } = lanes(lab);
  ctx.fillStyle = C.background;
  ctx.fillRect(0, 0, lab.width, lab.height);
  const theta = Math.atan(percent / 100);
  const w = lab.width - 2 * m;
  const scale = w / 16; // pixels per metre
  const cars: [Car, string, string, string][] = [
    [scene.lugre, C.car, "LuGre bristles", "holds"],
    [scene.formula, C.carFormula, "Slip formula (Magic Formula, speed floor 0.5 m/s)", "creeps"],
  ];
  cars.forEach(([c, colour, label], i) => {
    const top = m + i * (laneH + m);
    ctx.fillStyle = C.panel;
    ctx.fillRect(m, top, w, laneH);
    ctx.save();
    ctx.beginPath();
    ctx.rect(m, top, w, laneH);
    ctx.clip();
    // The road falls to the right; the start mark (where the front wheel
    // stood) sits 45% across and 70% down the lane.
    const ox = m + w * 0.45;
    const oy = top + laneH * 0.7;
    const along = (d: number): [number, number] => [ox + (d - 4) * Math.cos(theta) * scale, oy + (d - 4) * Math.sin(theta) * scale];
    const [ax, ay] = along(-30);
    const [bx, by] = along(40);
    ctx.strokeStyle = C.road;
    ctx.lineWidth = 3 * pr;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    // The start mark and the distance crept, thick so millimetres show.
    const [sx, sy] = along(4);
    const [cx, cy] = along(4 + c.x);
    ctx.strokeStyle = C.dim;
    ctx.lineWidth = pr;
    ctx.beginPath();
    ctx.moveTo(sx, sy - 10 * pr);
    ctx.lineTo(sx, sy + 10 * pr);
    ctx.stroke();
    ctx.strokeStyle = C.trail;
    ctx.lineWidth = 6 * pr;
    ctx.beginPath();
    ctx.moveTo(sx, sy + 8 * pr);
    ctx.lineTo(cx, cy + 8 * pr);
    ctx.stroke();
    const [px, py] = along(4 + c.x - 2.65);
    drawCar(ctx, px, py, theta, scale, colour);
    ctx.restore();
    ctx.fillStyle = C.text;
    ctx.font = font(pr, 12, "600");
    ctx.fillText(label, m + 8 * pr, top + 18 * pr);
    ctx.font = font(pr, 11);
    const moved = Math.abs(c.x) < 0.01 ? `${(c.x * 1000).toFixed(2)} mm` : `${(c.x * 100).toFixed(1)} cm`;
    ctx.fillText(`moved ${moved}, now ${(c.v * 1000).toFixed(2)} mm/s`, m + 8 * pr, top + 34 * pr);
    ctx.fillStyle = C.dim;
    ctx.fillText(`friction ${(-c.friction / 1000).toFixed(2)} kN up the slope`, m + 8 * pr, top + 49 * pr);
  });
  ctx.fillStyle = C.dim;
  ctx.font = font(pr, 10);
  ctx.fillText(
    `${percent.toFixed(0)}% slope, wheels locked, t = ${scene.time.toFixed(0)} s (×${SPEEDUP})`,
    m + 8 * pr,
    lab.height - m - 6 * pr,
  );
}

export function drawTow(lab: Lab, scene: TowScene, speed: number): void {
  const ctx = lab.ctx;
  const { pr, m } = lanes(lab);
  ctx.fillStyle = C.background;
  ctx.fillRect(0, 0, lab.width, lab.height);
  const w = lab.width - 2 * m;
  const laneH = (lab.height - 4 * m) * 0.27;
  const scale = w / 24;
  // The view follows the truck.
  const view = scene.truck - 16;
  const cars: [Car, number, string, string][] = [
    [scene.lugre, scene.ropeLugre, C.car, "LuGre bristles"],
    [scene.formula, scene.ropeFormula, C.carFormula, "Slip formula"],
  ];
  cars.forEach(([c, rope, colour, label], i) => {
    const top = m + i * (laneH + m);
    ctx.fillStyle = C.panel;
    ctx.fillRect(m, top, w, laneH);
    ctx.save();
    ctx.beginPath();
    ctx.rect(m, top, w, laneH);
    ctx.clip();
    const ground = top + laneH * 0.82;
    const toX = (x: number): number => m + (x - view) * scale;
    ctx.strokeStyle = C.road;
    ctx.lineWidth = 2 * pr;
    ctx.beginPath();
    ctx.moveTo(m, ground);
    ctx.lineTo(m + w, ground);
    ctx.stroke();
    // Road marks every metre, so the motion shows.
    ctx.fillStyle = C.road;
    for (let x = Math.floor(view); x < view + 21; x++) ctx.fillRect(toX(x), ground + 3 * pr, 2 * pr, 6 * pr);
    // The truck and the rope (zigzag when taut).
    // The truck: its rear (where the rope is tied) at its position.
    const tx = toX(scene.truck);
    const r = WHEEL * 1.3 * scale;
    ctx.fillStyle = C.truck;
    ctx.fillRect(tx, ground - r - 2.2 * scale, 3.4 * scale, 2.0 * scale);
    ctx.beginPath();
    ctx.roundRect(tx + 3.5 * scale, ground - r - 1.9 * scale, 1.6 * scale, 1.7 * scale, 0.2 * scale);
    ctx.fill();
    ctx.fillStyle = C.wheel;
    for (const wx of [0.8, 2.6, 4.3]) {
      ctx.beginPath();
      ctx.arc(tx + wx * scale, ground - r, r, 0, 2 * Math.PI);
      ctx.fill();
    }
    // The rope from the car's front bumper (3.8 m ahead of its rear wheel).
    const front = toX(c.x + 3.8);
    ctx.strokeStyle = C.rope;
    ctx.lineWidth = 2 * pr;
    ctx.beginPath();
    const ry = ground - 0.7 * scale;
    const n = 14;
    const taut = rope > 0;
    for (let k = 0; k <= n; k++) {
      const xx = front + ((tx - front) * k) / n;
      const yy = taut ? ry + (k % 2 === 0 || k === n ? 0 : (k % 4 === 1 ? -1 : 1) * Math.min(6, rope / 2000) * pr) : ry + Math.sin((Math.PI * k) / n) * 8 * pr;
      if (k === 0) ctx.moveTo(xx, yy);
      else ctx.lineTo(xx, yy);
    }
    ctx.stroke();
    drawCar(ctx, toX(c.x), ground, 0, scale, colour);
    ctx.restore();
    ctx.fillStyle = C.text;
    ctx.font = font(pr, 12, "600");
    ctx.fillText(label, m + 8 * pr, top + 18 * pr);
    ctx.font = font(pr, 11);
    ctx.fillText(`rope ${(rope / 1000).toFixed(2)} kN, car ${(c.v * 100).toFixed(1)} cm/s`, m + 8 * pr, top + 34 * pr);
  });
  // The rope's force over the last 40 s.
  const top = m + 2 * (laneH + m);
  const h = lab.height - top - m;
  ctx.fillStyle = C.panel;
  ctx.fillRect(m, top, w, h);
  const fmax = MASS * G * 1.25;
  const t1 = scene.time;
  const t0 = t1 - 40;
  const toX = (t: number): number => m + ((t - t0) / 40) * w;
  const toY = (f: number): number => top + h - 8 * pr - (f / fmax) * (h - 30 * pr);
  ctx.strokeStyle = "#232936";
  ctx.lineWidth = pr;
  for (let f = 0; f <= fmax; f += 4000) {
    ctx.beginPath();
    ctx.moveTo(m, toY(f));
    ctx.lineTo(m + w, toY(f));
    ctx.stroke();
  }
  ([1, 2] as const).forEach((j) => {
    ctx.strokeStyle = j === 1 ? C.car : C.carFormula;
    ctx.lineWidth = 2 * pr;
    ctx.beginPath();
    scene.history.forEach((pt, k) => (k === 0 ? ctx.moveTo(toX(pt[0]), toY(pt[j])) : ctx.lineTo(toX(pt[0]), toY(pt[j]))));
    ctx.stroke();
  });
  ctx.fillStyle = C.text;
  ctx.font = font(pr, 12, "600");
  ctx.fillText("Rope force, last 40 s (lines every 4 kN)", m + 8 * pr, top + 18 * pr);
  ctx.fillStyle = C.dim;
  ctx.font = font(pr, 10);
  ctx.fillText(`truck at ${(speed * 100).toFixed(0)} cm/s, wheels locked, ×${SPEEDUP} time`, m + 8 * pr, top + 32 * pr);
}
