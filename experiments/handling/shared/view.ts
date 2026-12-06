/// <reference path="../../../sdk/web/simlab.d.ts" />
// Drawing a handling run, from above. The world: grass, the course's road,
// lines and cones, tyre marks, and the car with each tyre's force (red) and
// the car's velocity (green). Over it, four panels:
//
// - top left, the numbers: speed, steering, lateral acceleration, sideslip;
// - top right, yaw rate over the last 8 s against the yaw rate the steering
//   asks for if the tyres did not slip (v tan δ / L): below it the car
//   understeers, above it it oversteers;
// - bottom left, each tyre's force inside its friction circle (the most it
//   can give at its load);
// - bottom right, the g-g diagram: the car's acceleration, forward against
//   sideways, inside a circle of μg.
//
// Tyre marks are painted once into a canvas anchored to the world (5 px a
// metre), and drawn scaled each frame: one image, not thousands of strokes
// (WebKit strokes many paths slowly; see LEARNINGS.md).

import { CAR, G } from "./car.ts";
import type { Course, Point } from "./course.ts";
import type { Vehicle } from "./vehicle.ts";

const C = {
  grass: "#1a271e",
  grid: "rgba(255, 255, 255, 0.035)",
  road: "#2a2f38",
  line: "rgba(235, 238, 245, 0.75)",
  cone: "#ff8c42",
  path: "rgba(120, 170, 255, 0.35)",
  panel: "rgba(16, 19, 26, 0.86)",
  text: "rgba(215, 220, 230, 0.92)",
  dim: "rgba(160, 168, 184, 0.8)",
  force: "#ff5d73",
  velocity: "#5bd6a0",
  wheel: "#0d0f13",
  actual: "#e8ecf4",
  asked: "#5b8def",
  point: "#ffd166",
  over: "#ff5d73",
};

/** Marks canvas: metres covered across and pixels per metre. */
const MARKS_SPAN = 280;
const MARKS_SCALE = 5;

export interface Readout {
  label: string;
  manual: boolean;
  manoeuvre: string;
  /** Extra lines for the numbers panel (a test's result). */
  notes: string[];
  mu: number;
}

function font(pr: number, size: number, weight = ""): string {
  return `${weight} ${Math.round(size * pr)}px -apple-system, system-ui, sans-serif`.trim();
}

export class View {
  zoom = 1;
  private cam: Point | null = null;
  private marks: OffscreenCanvas;
  private marksCtx: OffscreenCanvasRenderingContext2D;
  private marksOrigin: Point = [0, 0];
  private lastWheels: Point[] | null = null;
  /** [t, yaw rate, yaw rate asked for] (rad/s), and [ax, ay] (m/s²) history. */
  private yaw: [number, number, number][] = [];
  private gg: [number, number][] = [];

  /** The car's colour. */
  readonly tint: string;

  constructor(tint: string) {
    this.tint = tint;
    this.marks = new OffscreenCanvas(MARKS_SPAN * MARKS_SCALE, MARKS_SPAN * MARKS_SCALE);
    this.marksCtx = this.marks.getContext("2d")!;
  }

  /** Starts a run: clears marks and history, and centres the marks canvas on the course. */
  reset(course: Course): void {
    this.marksOrigin = course.centre;
    this.marksCtx.clearRect(0, 0, this.marks.width, this.marks.height);
    this.lastWheels = null;
    this.yaw = [];
    this.gg = [];
    this.cam = null;
  }

  /** Records the car's state for the charts and paints new tyre marks (once a frame). */
  record(car: Vehicle, time: number): void {
    const asked = (car.u * Math.tan(car.steer)) / CAR.wheelbase;
    this.yaw.push([time, car.r, asked]);
    while (this.yaw.length > 0 && this.yaw[0]![0] < time - 8) this.yaw.shift();
    this.gg.push([car.ax, car.ay]);
    if (this.gg.length > 180) this.gg.shift();
    // Tyre marks where a tyre slides (beyond 70% of its peak slip).
    const c = Math.cos(car.heading);
    const s = Math.sin(car.heading);
    const now: Point[] = [];
    for (const w of car.wheels) {
      const offsets = w.tyres === 2 ? [CAR.track / 2, -CAR.track / 2] : [0];
      for (const o of offsets) now.push([car.x + c * w.x - s * (w.y + o), car.y + s * w.x + c * (w.y + o)]);
    }
    const ctx = this.marksCtx;
    const [ox, oy] = this.marksOrigin;
    const toM = (p: Point): Point => [(p[0] - ox + MARKS_SPAN / 2) * MARKS_SCALE, (MARKS_SPAN / 2 - (p[1] - oy)) * MARKS_SCALE];
    if (this.lastWheels && this.lastWheels.length === now.length && !car.tyreless) {
      ctx.lineCap = "round";
      ctx.lineWidth = 0.24 * MARKS_SCALE;
      let k = 0;
      for (const w of car.wheels) {
        const n = w.tyres === 2 ? 2 : 1;
        for (let j = 0; j < n; j++, k++) {
          const strength = Math.min(1, (w.slip - 0.7) * 1.2);
          if (strength <= 0) continue;
          const [ax, ay] = toM(this.lastWheels[k]!);
          const [bx, by] = toM(now[k]!);
          ctx.strokeStyle = `rgba(0, 0, 0, ${(0.85 * strength).toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();
        }
      }
    }
    this.lastWheels = now;
  }

  draw(lab: Lab, car: Vehicle, course: Course, target: Point | null, readout: Readout): void {
    const ctx = lab.ctx;
    const W = lab.width;
    const H = lab.height;
    const pr = lab.pixelRatio;
    // Camera: follows the car (a little ahead of it), smoothly.
    const ahead: Point = [car.x + Math.cos(car.heading) * car.u * 0.4, car.y + Math.sin(car.heading) * car.u * 0.4];
    if (!this.cam) this.cam = ahead;
    this.cam = [this.cam[0] + (ahead[0] - this.cam[0]) * 0.08, this.cam[1] + (ahead[1] - this.cam[1]) * 0.08];
    const scale = (W / course.view) * this.zoom;
    const [camX, camY] = this.cam;
    const toS = (x: number, y: number): Point => [W / 2 + (x - camX) * scale, H / 2 - (y - camY) * scale];

    ctx.fillStyle = C.grass;
    ctx.fillRect(0, 0, W, H);
    // A 10 m grid, so motion shows on open ground.
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = pr;
    ctx.beginPath();
    const x0 = Math.floor((camX - W / 2 / scale) / 10) * 10;
    const y0 = Math.floor((camY - H / 2 / scale) / 10) * 10;
    for (let x = x0; x < camX + W / 2 / scale + 10; x += 10) {
      const [sx] = toS(x, 0);
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, H);
    }
    for (let y = y0; y < camY + H / 2 / scale + 10; y += 10) {
      const [, sy] = toS(0, y);
      ctx.moveTo(0, sy);
      ctx.lineTo(W, sy);
    }
    ctx.stroke();
    // The course.
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    const poly = (pts: Point[], closed: boolean): void => {
      ctx.beginPath();
      pts.forEach(([x, y], i) => {
        const [sx, sy] = toS(x, y);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      if (closed) ctx.closePath();
    };
    for (const road of course.paint.roads) {
      ctx.strokeStyle = C.road;
      ctx.lineWidth = road.width * scale;
      poly(road.points, road.closed);
      ctx.stroke();
    }
    for (const line of course.paint.lines) {
      ctx.strokeStyle = C.line;
      ctx.lineWidth = Math.max(pr, 0.15 * scale);
      ctx.setLineDash(line.dashed ? [3 * scale, 3 * scale] : []);
      poly(line.points, line.closed);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // Tyre marks.
    const [ox, oy] = this.marksOrigin;
    const [mx, my] = toS(ox - MARKS_SPAN / 2, oy + MARKS_SPAN / 2);
    ctx.drawImage(this.marks, mx, my, MARKS_SPAN * scale, MARKS_SPAN * scale);
    // Cones.
    ctx.fillStyle = C.cone;
    for (const [x, y] of course.paint.cones) {
      const [sx, sy] = toS(x, y);
      if (sx < -10 || sy < -10 || sx > W + 10 || sy > H + 10) continue;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(2 * pr, 0.25 * scale), 0, 2 * Math.PI);
      ctx.fill();
    }
    // The scripted driver's aim.
    if (target && !readout.manual) {
      const [tx, ty] = toS(target[0], target[1]);
      ctx.strokeStyle = C.path;
      ctx.lineWidth = 1.5 * pr;
      ctx.beginPath();
      ctx.arc(tx, ty, 4 * pr, 0, 2 * Math.PI);
      ctx.stroke();
    }
    this.drawCar(ctx, car, toS, scale, pr);
    this.drawPanels(lab, car, readout);
  }

  private drawCar(ctx: OffscreenCanvasRenderingContext2D, car: Vehicle, toS: (x: number, y: number) => Point, scale: number, pr: number): void {
    const [cx, cy] = toS(car.x, car.y);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-car.heading);
    // Body (x forward = right on screen before rotation; y left = up).
    const l = CAR.length * scale;
    const w = CAR.width * scale;
    const front = (CAR.length / 2 + (CAR.a - CAR.b) / 2) * scale;
    // Wheels first, under the body's edges.
    for (const wheel of car.wheels) {
      const offsets = wheel.tyres === 2 ? [CAR.track / 2, -CAR.track / 2] : [0];
      for (const o of offsets) {
        ctx.save();
        ctx.translate(wheel.x * scale, -(wheel.y + o) * scale);
        ctx.rotate(-wheel.steer);
        ctx.fillStyle = C.wheel;
        ctx.fillRect(-0.33 * scale, -0.11 * scale, 0.66 * scale, 0.22 * scale);
        ctx.restore();
      }
    }
    ctx.fillStyle = this.tint;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.roundRect(front - l, -w / 2, l, w, 0.35 * scale);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(10, 14, 20, 0.55)";
    ctx.beginPath();
    ctx.roundRect(front - l * 0.62, -w * 0.4, l * 0.32, w * 0.8, 0.2 * scale);
    ctx.fill();
    // Each tyre's force, 1 m per 2 kN (drawn per tyre).
    const k = scale / 2000;
    ctx.strokeStyle = C.force;
    ctx.lineWidth = 2 * pr;
    ctx.beginPath();
    for (const wheel of car.wheels) {
      if (car.tyreless) break;
      const n = wheel.tyres;
      const offsets = n === 2 ? [CAR.track / 2, -CAR.track / 2] : [0];
      const cs = Math.cos(wheel.steer);
      const sn = Math.sin(wheel.steer);
      const fx = (cs * wheel.fx - sn * wheel.fy) / n;
      const fy = (sn * wheel.fx + cs * wheel.fy) / n;
      for (const o of offsets) {
        const x0 = wheel.x * scale;
        const y0 = -(wheel.y + o) * scale;
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0 + fx * k, y0 - fy * k);
      }
    }
    ctx.stroke();
    // Velocity of the centre of gravity: 1 m per 4 m/s.
    ctx.strokeStyle = C.velocity;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo((car.u / 4) * scale, (-car.v / 4) * scale);
    ctx.stroke();
    ctx.restore();
  }

  private drawPanels(lab: Lab, car: Vehicle, readout: Readout): void {
    const ctx = lab.ctx;
    const pr = lab.pixelRatio;
    const W = lab.width;
    const H = lab.height;
    const m = 12 * pr;
    // Numbers.
    const speed = Math.hypot(car.u, car.v);
    const beta = Math.atan2(car.v, Math.max(Math.abs(car.u), 0.1));
    const lines: [string, string][] = [
      ["speed", `${(speed * 3.6).toFixed(0)} km/h`],
      ["steering (wheels)", `${((car.steer * 180) / Math.PI).toFixed(1)}°`],
      ["lateral accel.", `${(car.ay / G).toFixed(2)} g`],
      ["yaw rate", `${((car.r * 180) / Math.PI).toFixed(1)}°/s`],
      ["sideslip", `${((beta * 180) / Math.PI).toFixed(1)}°`],
    ];
    const pw = 220 * pr;
    const ph = (54 + lines.length * 16 + readout.notes.length * 15) * pr;
    ctx.fillStyle = C.panel;
    ctx.fillRect(m, m, pw, ph);
    ctx.fillStyle = C.text;
    ctx.font = font(pr, 12, "600");
    ctx.fillText(readout.label, m + 10 * pr, m + 18 * pr);
    ctx.font = font(pr, 10);
    ctx.fillStyle = C.dim;
    ctx.fillText(readout.manual ? "you drive: W A S D, Space, R resets" : `${readout.manoeuvre}, scripted (W A S D to drive)`, m + 10 * pr, m + 33 * pr);
    ctx.font = font(pr, 11);
    lines.forEach(([k, v], i) => {
      const y = m + (52 + i * 16) * pr;
      ctx.fillStyle = C.dim;
      ctx.fillText(k, m + 10 * pr, y);
      ctx.fillStyle = C.text;
      ctx.fillText(v, m + 130 * pr, y);
    });
    ctx.fillStyle = C.point;
    readout.notes.forEach((note, i) => ctx.fillText(note, m + 10 * pr, m + (52 + lines.length * 16 + i * 15) * pr));

    // Yaw rate against what the steering asks for.
    const cw = Math.min(330 * pr, W * 0.34);
    const ch = 120 * pr;
    const cx = W - m - cw;
    ctx.fillStyle = C.panel;
    ctx.fillRect(cx, m, cw, ch);
    let peak = 0.2;
    for (const [, r, a] of this.yaw) peak = Math.max(peak, Math.abs(r), Math.abs(a));
    const t1 = this.yaw.length > 0 ? this.yaw[this.yaw.length - 1]![0] : 0;
    const toX = (t: number): number => cx + 8 * pr + ((t - (t1 - 8)) / 8) * (cw - 16 * pr);
    const mid = m + 36 * pr + (ch - 44 * pr) / 2;
    const toY = (r: number): number => mid - (r / peak) * ((ch - 44 * pr) / 2);
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.lineWidth = pr;
    ctx.beginPath();
    ctx.moveTo(cx + 8 * pr, mid);
    ctx.lineTo(cx + cw - 8 * pr, mid);
    ctx.stroke();
    const trace = (j: 1 | 2, colour: string, dashed: boolean): void => {
      ctx.strokeStyle = colour;
      ctx.lineWidth = 1.8 * pr;
      ctx.setLineDash(dashed ? [4 * pr, 3 * pr] : []);
      ctx.beginPath();
      this.yaw.forEach((pt, i) => (i === 0 ? ctx.moveTo(toX(pt[0]), toY(pt[j])) : ctx.lineTo(toX(pt[0]), toY(pt[j]))));
      ctx.stroke();
      ctx.setLineDash([]);
    };
    trace(2, C.asked, true);
    trace(1, C.actual, false);
    ctx.font = font(pr, 11, "600");
    ctx.fillStyle = C.text;
    ctx.fillText("Yaw rate, last 8 s", cx + 10 * pr, m + 17 * pr);
    ctx.font = font(pr, 10);
    ctx.fillStyle = C.actual;
    ctx.fillText("actual", cx + 10 * pr, m + 31 * pr);
    ctx.fillStyle = C.asked;
    ctx.fillText("asked for by the steering (v tan δ / L)", cx + 52 * pr, m + 31 * pr);

    // Tyres in their friction circles, laid out as on the car.
    const tw = 150 * pr;
    const th = 170 * pr;
    const ty = H - m - th;
    ctx.fillStyle = C.panel;
    ctx.fillRect(m, ty, tw, th);
    ctx.fillStyle = C.text;
    ctx.font = font(pr, 11, "600");
    ctx.fillText("Tyres", m + 10 * pr, ty + 17 * pr);
    const r = 24 * pr;
    if (car.tyreless) {
      ctx.font = font(pr, 10);
      ctx.fillStyle = C.dim;
      ["No tyres: the car goes", "where its wheels point,", "at any speed."].forEach((t, i) => ctx.fillText(t, m + 10 * pr, ty + (44 + i * 14) * pr));
    } else {
      for (const wheel of car.wheels) {
        const sides = wheel.tyres === 2 ? [1, -1] : [Math.sign(wheel.y) || 1];
        for (const side of sides) {
          const px = m + tw / 2 - side * 36 * pr;
          const py = ty + (wheel.x > 0 ? 58 : 128) * pr;
          ctx.strokeStyle = "rgba(255,255,255,0.35)";
          ctx.lineWidth = pr;
          ctx.beginPath();
          ctx.arc(px, py, r, 0, 2 * Math.PI);
          ctx.stroke();
          const cap = Math.max(wheel.capacity, 1);
          const fx = wheel.fx / cap;
          const fy = wheel.fy / cap;
          const over = Math.hypot(fx, fy) > 1.001;
          ctx.strokeStyle = over ? C.over : C.point;
          ctx.lineWidth = 2.2 * pr;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px - fy * r, py - fx * r);
          ctx.stroke();
        }
      }
      ctx.font = font(pr, 9);
      ctx.fillStyle = C.dim;
      ctx.fillText("front", m + tw / 2 - 12 * pr, ty + 30 * pr);
    }

    // g-g diagram.
    const gs = 150 * pr;
    const gx = W - m - gs;
    const gy = H - m - gs;
    ctx.fillStyle = C.panel;
    ctx.fillRect(gx, gy, gs, gs);
    const gcx = gx + gs / 2;
    const gcy = gy + gs / 2 + 6 * pr;
    const gr = gs * 0.36;
    const range = Math.max(1.2, readout.mu * 1.2);
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = pr;
    ctx.beginPath();
    ctx.arc(gcx, gcy, (gr * readout.mu) / range, 0, 2 * Math.PI);
    ctx.moveTo(gx + 8 * pr, gcy);
    ctx.lineTo(gx + gs - 8 * pr, gcy);
    ctx.moveTo(gcx, gy + 24 * pr);
    ctx.lineTo(gcx, gy + gs - 4 * pr);
    ctx.stroke();
    ctx.strokeStyle = C.point;
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    this.gg.forEach(([ax, ay], i) => {
      const px = gcx - (ay / G / range) * gr;
      const py = gcy - (ax / G / range) * gr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = C.point;
    ctx.beginPath();
    ctx.arc(gcx - (car.ay / G / range) * gr, gcy - (car.ax / G / range) * gr, 3.5 * pr, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = C.text;
    ctx.font = font(pr, 11, "600");
    ctx.fillText("Acceleration (g)", gx + 10 * pr, gy + 17 * pr);
    ctx.font = font(pr, 9);
    ctx.fillStyle = C.dim;
    ctx.fillText(`circle: μ = ${readout.mu.toFixed(2)}`, gx + 10 * pr, gy + gs - 8 * pr);
  }
}
