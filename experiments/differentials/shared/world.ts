/// <reference path="../../../sdk/web/simlab.d.ts" />
// The world the drivetrain experiments drive in (Differentials and Drive
// Layouts keep identical copies of this file): scenes (a road, what is
// painted on it, the surface under each point, a slope, and a script for
// the pedals), a driver who steers along the scene's path by pure pursuit
// until W A S D take over, a run that steps it all, and the view from
// above with each wheel's speed and torque.

import { CAR, G } from "./car.ts";
import { type Controls, type Driveline, FourWheelCar } from "./fourwheel.ts";
import { RPM } from "./powertrain.ts";
import { type Surface, TYRE } from "./tyre.ts";

export type Point = [number, number];

/** A polyline to follow, with distances along it. */
export class Path {
  readonly points: Point[];
  readonly s: number[];
  readonly length: number;

  constructor(points: Point[]) {
    this.points = points;
    this.s = [0];
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1]!;
      const [bx, by] = points[i]!;
      this.s.push(this.s[i - 1]! + Math.hypot(bx - ax, by - ay));
    }
    this.length = this.s[this.s.length - 1]!;
  }

  at(s: number): Point {
    const d = Math.min(Math.max(s, 0), this.length);
    let lo = 0;
    let hi = this.s.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.s[mid]! <= d) lo = mid;
      else hi = mid;
    }
    const seg = this.s[hi]! - this.s[lo]!;
    const t = seg > 0 ? (d - this.s[lo]!) / seg : 0;
    const [ax, ay] = this.points[lo]!;
    const [bx, by] = this.points[hi]!;
    return [ax + (bx - ax) * t, ay + (by - ay) * t];
  }

  /** The distance along the path of the point nearest (x, y), searched within 40 m of `hint`. */
  nearest(x: number, y: number, hint = Number.NaN): number {
    let best = Number.POSITIVE_INFINITY;
    let bestS = 0;
    for (let i = 0; i < this.points.length - 1; i++) {
      // Only segments that reach within 40 m of the hint (a long straight
      // is one segment: judge it by its whole span, not where it starts).
      if (!Number.isNaN(hint) && (this.s[i + 1]! < hint - 40 || this.s[i]! > hint + 40)) continue;
      const [ax, ay] = this.points[i]!;
      const [bx, by] = this.points[i + 1]!;
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
      const d = Math.hypot(ax + dx * t - x, ay + dy * t - y);
      if (d < best) {
        best = d;
        bestS = this.s[i]! + t * Math.sqrt(len2);
      }
    }
    return bestS;
  }
}

/** A straight line, then an arc of `turn` radians (+ left) of radius r, then straight again. */
export function bend(start: number, r: number, turn: number, after: number): Point[] {
  const pts: Point[] = [];
  for (let x = -start; x < 0; x += 1) pts.push([x, 0]);
  const n = Math.max(8, Math.round((Math.abs(turn) * r) / 1));
  const side = Math.sign(turn);
  for (let i = 0; i <= n; i++) {
    const a = (turn * i) / n;
    pts.push([r * Math.sin(Math.abs(a)), side * r * (1 - Math.cos(a))]);
  }
  const [ex, ey] = pts[pts.length - 1]!;
  for (let d = 1; d <= after; d += 1) pts.push([ex + d * Math.cos(turn), ey + d * Math.sin(turn)]);
  return pts;
}

/** What a scene is: where to drive, on what, and how to work the pedals. */
export interface Scene {
  name: string;
  start: { x: number; y: number; heading: number; speed: number };
  /** Metres across the view, and the middle of where the car goes (tyre marks are kept within 140 m of it). */
  view: number;
  centre: Point;
  path: Path;
  /** Roads (polylines with a width) and patches of other surfaces (polygons with a colour and a label). */
  roads: { points: Point[]; width: number }[];
  patches: { points: Point[]; colour: string; label: string }[];
  surfaceAt(x: number, y: number): Surface;
  /** Slope along the road (rise / run, + uphill). */
  grade: number;
  /** The scripted throttle and brake at time t. */
  pedals(t: number, car: FourWheelCar, along: number): { throttle: number; brake: number };
  /** The scripted steering, for scenes that hold it (pure pursuit along the path without it, or while it gives undefined). */
  steer?(t: number, car: FourWheelCar): number | undefined;
  /** Whether the scripted run is over (it then starts again). */
  done(t: number, car: FourWheelCar, along: number): boolean;
  /** Called every step while scripted, to measure. */
  measure(t: number, car: FourWheelCar, along: number): void;
  /** What the run has measured, for the panel and the console. */
  notes(): string[];
}

const DRIVING = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

export class Run {
  readonly car: FourWheelCar;
  readonly line: Driveline;
  readonly scene: Scene;
  manual = false;
  time = 0;
  along = Number.NaN;
  controls: Controls = { steer: 0, throttle: 0, brake: 0 };
  /** [time, wheel speeds over the ground (m/s) ×4, car speed] for the chart. */
  history: number[][] = [];
  private crossTrack = 0;
  readonly rollFront: number;

  /** `setup` changes the car: the front axle's share of the roll stiffness and of the weight. */
  constructor(line: Driveline, scene: Scene, setup: { rollFront?: number; frontWeight?: number } = {}) {
    this.line = line;
    this.scene = scene;
    this.rollFront = setup.rollFront ?? CAR.rollFront;
    this.car = new FourWheelCar(line.driven, scene.surfaceAt(scene.start.x, scene.start.y), setup.frontWeight);
    const s = scene.start;
    this.car.place(s.x, s.y, s.heading, s.speed);
    this.line.reset(s.speed);
  }

  key(code: string): void {
    if (DRIVING.has(code)) this.manual = true;
  }

  /** Pure pursuit with a little integral action on the distance from the path (as Vehicle Handling's driver). */
  private pursue(dt: number): number {
    const car = this.car;
    const speed = Math.max(Math.abs(car.u), 1);
    const rx = car.x - car.b * Math.cos(car.heading);
    const ry = car.y - car.b * Math.sin(car.heading);
    const path = this.scene.path;
    this.along = path.nearest(rx, ry, this.along);
    const ahead = 2 + 0.3 * speed;
    const [tx, ty] = path.at(this.along + ahead);
    const [px, py] = path.at(this.along);
    const [qx, qy] = path.at(this.along + 1);
    const len = Math.hypot(qx - px, qy - py) || 1;
    const across = ((qx - px) * (ry - py) - (qy - py) * (rx - px)) / len;
    this.crossTrack = Math.max(-0.1, Math.min(0.1, this.crossTrack - 0.02 * across * dt));
    const alpha = Math.atan2(ty - ry, tx - rx) - car.heading;
    return Math.atan((2 * CAR.wheelbase * Math.sin(alpha)) / ahead) + this.crossTrack;
  }

  step(dt: number, keys: ReadonlySet<string> = new Set()): void {
    this.time += dt;
    const car = this.car;
    let target: number;
    let throttle: number;
    let brake: number;
    if (this.manual) {
      const lock = Math.min(CAR.maxSteer, Math.max(0.05, Math.atan((CAR.wheelbase * 25) / Math.max(car.u * car.u, 1))));
      target = (keys.has("KeyA") || keys.has("ArrowLeft") ? lock : 0) - (keys.has("KeyD") || keys.has("ArrowRight") ? lock : 0);
      throttle = keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0;
      brake = keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0;
    } else {
      const held = this.scene.steer?.(this.time, car);
      target = Math.max(-CAR.maxSteer, Math.min(CAR.maxSteer, held ?? this.pursue(dt)));
      if (held !== undefined) this.along = this.scene.path.nearest(car.x, car.y, this.along);
      ({ throttle, brake } = this.scene.pedals(this.time, car, this.along));
    }
    const rate = CAR.steerRate * dt;
    const steer = this.controls.steer + Math.max(-rate, Math.min(rate, target - this.controls.steer));
    this.controls = { steer, throttle, brake };
    car.step(dt, this.controls, this.line, (x, y) => this.scene.surfaceAt(x, y), this.scene.grade, this.rollFront);
    if (!this.manual) this.scene.measure(this.time, car, this.along);
  }

  finished(): boolean {
    return !this.manual && this.scene.done(this.time, this.car, this.along);
  }

  record(): void {
    this.history.push([this.time, ...this.car.wheels.map((w) => w.omega * TYRE.radius), Math.hypot(this.car.u, this.car.v)]);
    while (this.history.length > 0 && this.history[0]![0]! < this.time - 8) this.history.shift();
  }
}

const C = {
  grass: "#1a271e",
  grid: "rgba(255, 255, 255, 0.035)",
  road: "#2a2f38",
  panel: "rgba(16, 19, 26, 0.88)",
  text: "rgba(215, 220, 230, 0.92)",
  dim: "rgba(160, 168, 184, 0.8)",
  force: "#ff5d73",
  velocity: "#5bd6a0",
  wheel: "#0d0f13",
  drive: "#f2a65a",
  point: "#ffd166",
  wheels: ["#7aa2f7", "#5bd6a0", "#f2a65a", "#ff5d73"],
};

function font(pr: number, size: number, weight = ""): string {
  return `${weight} ${Math.round(size * pr)}px -apple-system, system-ui, sans-serif`.trim();
}

const MARKS_SPAN = 280;
const MARKS_SCALE = 5;

export class View {
  readonly tint: string;
  /**
   * What the view is about: the drive (each driven wheel's drive torque,
   * the driven wheels in the chart) or the brakes (each wheel's brake
   * torque, all four wheels in the chart).
   */
  readonly about: "drive" | "brakes";
  zoom = 1;
  private cam: Point | null = null;
  private marks: OffscreenCanvas;
  private marksCtx: OffscreenCanvasRenderingContext2D;
  private origin: Point = [0, 0];
  private last: Point[] | null = null;

  constructor(tint: string, about: "drive" | "brakes" = "drive") {
    this.tint = tint;
    this.about = about;
    this.marks = new OffscreenCanvas(MARKS_SPAN * MARKS_SCALE, MARKS_SPAN * MARKS_SCALE);
    this.marksCtx = this.marks.getContext("2d")!;
  }

  reset(scene: Scene): void {
    this.origin = scene.centre;
    this.marksCtx.clearRect(0, 0, this.marks.width, this.marks.height);
    this.last = null;
    this.cam = null;
  }

  /** Paints tyre marks where a tyre slides or spins (beyond 70% of its peak slip), once a frame. */
  mark(car: FourWheelCar): void {
    const now = [0, 1, 2, 3].map((i) => car.wheelAt(i));
    const [ox, oy] = this.origin;
    const toM = (p: Point): Point => [(p[0] - ox + MARKS_SPAN / 2) * MARKS_SCALE, (MARKS_SPAN / 2 - (p[1] - oy)) * MARKS_SCALE];
    if (this.last) {
      const ctx = this.marksCtx;
      ctx.lineCap = "round";
      ctx.lineWidth = 0.24 * MARKS_SCALE;
      car.wheels.forEach((w, i) => {
        const strength = Math.min(1, (w.slip - 0.7) * 1.2);
        if (strength <= 0) return;
        ctx.strokeStyle = `rgba(0, 0, 0, ${(0.85 * strength).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(...toM(this.last![i]!));
        ctx.lineTo(...toM(now[i]!));
        ctx.stroke();
      });
    }
    this.last = now;
  }

  draw(lab: Lab, run: Run, label: string, extra: string[]): void {
    const ctx = lab.ctx;
    const W = lab.width;
    const H = lab.height;
    const pr = lab.pixelRatio;
    const car = run.car;
    const scene = run.scene;
    const ahead: Point = [car.x + Math.cos(car.heading) * car.u * 0.3, car.y + Math.sin(car.heading) * car.u * 0.3];
    this.cam ??= ahead;
    this.cam = [this.cam[0] + (ahead[0] - this.cam[0]) * 0.08, this.cam[1] + (ahead[1] - this.cam[1]) * 0.08];
    const scale = (W / scene.view) * this.zoom;
    const [camX, camY] = this.cam;
    const toS = (x: number, y: number): Point => [W / 2 + (x - camX) * scale, H / 2 - (y - camY) * scale];
    ctx.fillStyle = C.grass;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = pr;
    ctx.beginPath();
    for (let x = Math.floor((camX - W / 2 / scale) / 10) * 10; x < camX + W / 2 / scale + 10; x += 10) {
      const [sx] = toS(x, 0);
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, H);
    }
    for (let y = Math.floor((camY - H / 2 / scale) / 10) * 10; y < camY + H / 2 / scale + 10; y += 10) {
      const [, sy] = toS(0, y);
      ctx.moveTo(0, sy);
      ctx.lineTo(W, sy);
    }
    ctx.stroke();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    for (const road of scene.roads) {
      ctx.strokeStyle = C.road;
      ctx.lineWidth = road.width * scale;
      ctx.beginPath();
      road.points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(...toS(x, y)) : ctx.lineTo(...toS(x, y))));
      ctx.stroke();
    }
    for (const patch of scene.patches) {
      ctx.fillStyle = patch.colour;
      ctx.beginPath();
      patch.points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(...toS(x, y)) : ctx.lineTo(...toS(x, y))));
      ctx.closePath();
      ctx.fill();
    }
    // The line the driver means to follow, dashed.
    ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = pr;
    ctx.setLineDash([6 * pr, 6 * pr]);
    ctx.beginPath();
    scene.path.points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(...toS(x, y)) : ctx.lineTo(...toS(x, y))));
    ctx.stroke();
    ctx.setLineDash([]);
    const [ox, oy] = this.origin;
    const [mx, my] = toS(ox - MARKS_SPAN / 2, oy + MARKS_SPAN / 2);
    ctx.drawImage(this.marks, mx, my, MARKS_SPAN * scale, MARKS_SPAN * scale);
    // The car.
    const [cx, cy] = toS(car.x, car.y);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-car.heading);
    for (const w of car.wheels) {
      ctx.save();
      ctx.translate(w.x * scale, -w.y * scale);
      ctx.rotate(-w.steer);
      ctx.fillStyle = w.driven ? "#2a1d10" : C.wheel;
      ctx.fillRect(-0.33 * scale, -0.11 * scale, 0.66 * scale, 0.22 * scale);
      ctx.restore();
    }
    const front = (CAR.length / 2 + (car.a - car.b) / 2) * scale;
    ctx.fillStyle = this.tint;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.roundRect(front - CAR.length * scale, (-CAR.width / 2) * scale, CAR.length * scale, CAR.width * scale, 0.35 * scale);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = C.force;
    ctx.lineWidth = 2 * pr;
    ctx.beginPath();
    const k = scale / 2000;
    for (const w of car.wheels) {
      const cs = Math.cos(w.steer);
      const sn = Math.sin(w.steer);
      ctx.moveTo(w.x * scale, -w.y * scale);
      ctx.lineTo(w.x * scale + (cs * w.fx - sn * w.fy) * k, -w.y * scale - (sn * w.fx + cs * w.fy) * k);
    }
    ctx.stroke();
    ctx.strokeStyle = C.velocity;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo((car.u / 4) * scale, (-car.v / 4) * scale);
    ctx.stroke();
    ctx.restore();
    // Patch labels.
    ctx.font = font(pr, 10);
    ctx.fillStyle = "rgba(255,255,255,0.65)";
    for (const patch of scene.patches) {
      if (!patch.label) continue;
      const [x, y] = patch.points[0]!;
      const [sx, sy] = toS(x, y);
      if (sx > -100 && sx < W && sy > 0 && sy < H + 20) ctx.fillText(patch.label, sx + 4 * pr, sy - 4 * pr);
    }
    this.panels(lab, run, label, extra);
  }

  private panels(lab: Lab, run: Run, label: string, extra: string[]): void {
    const ctx = lab.ctx;
    const pr = lab.pixelRatio;
    const W = lab.width;
    const H = lab.height;
    const m = 12 * pr;
    const car = run.car;
    // Numbers.
    const lines: [string, string][] = [
      ["speed", `${(Math.hypot(car.u, car.v) * 3.6).toFixed(0)} km/h`],
      ["engine", `${Math.round(run.line.engineSpeed() * RPM)} rpm, ${run.line.gear()}`],
      ["acceleration", `${(car.ax / G).toFixed(2)} g forward, ${(car.ay / G).toFixed(2)} g side`],
      ["yaw rate", `${((car.r * 180) / Math.PI).toFixed(1)}°/s`],
      ["time", `${run.time.toFixed(1)} s`],
    ];
    const pw = 280 * pr;
    const notes = [...run.scene.notes(), ...extra];
    const ph = (58 + lines.length * 16 + notes.length * 15) * pr;
    ctx.fillStyle = C.panel;
    ctx.fillRect(m, m, pw, ph);
    ctx.fillStyle = C.text;
    ctx.font = font(pr, 12, "600");
    ctx.fillText(label, m + 10 * pr, m + 18 * pr);
    ctx.font = font(pr, 10);
    ctx.fillStyle = C.dim;
    ctx.fillText(run.manual ? "you drive: W A S D, R resets" : `${run.scene.name}, scripted (W A S D to drive)`, m + 10 * pr, m + 33 * pr, pw - 20 * pr);
    ctx.font = font(pr, 11);
    lines.forEach(([kk, v], i) => {
      const y = m + (52 + i * 16) * pr;
      ctx.fillStyle = C.dim;
      ctx.fillText(kk, m + 10 * pr, y);
      ctx.fillStyle = C.text;
      ctx.fillText(v, m + 100 * pr, y);
    });
    ctx.fillStyle = C.point;
    notes.forEach((n, i) => ctx.fillText(n, m + 10 * pr, m + (52 + lines.length * 16 + i * 15) * pr, pw - 20 * pr));
    ctx.fillStyle = C.dim;
    ctx.fillText(run.line.status(), m + 10 * pr, m + ph - 8 * pr, pw - 20 * pr);
    // The four wheels: the friction circle, its size the wheel's load (the
    // faint ring is a quarter of the car's weight), with the force as a
    // share of what the tyre can give; a bar of drive torque, and the
    // wheel's speed against its own speed over the ground.
    const quarter = (CAR.mass * G) / 4;
    const tw = 280 * pr;
    const th = 190 * pr;
    const ty = H - m - th;
    ctx.fillStyle = C.panel;
    ctx.fillRect(m, ty, tw, th);
    ctx.fillStyle = C.text;
    ctx.font = font(pr, 11, "600");
    ctx.fillText("Wheels (front at the top)", m + 10 * pr, ty + 17 * pr);
    car.wheels.forEach((w, i) => {
      // Each wheel's own speed over the ground: in a turn the outside
      // wheels travel faster than the car's centre.
      const ground = Math.max(Math.hypot(car.u - car.r * w.y, car.v + car.r * w.x), 0.5);
      const col = i % 2 === 0 ? 0 : 1;
      const row = i < 2 ? 0 : 1;
      const cx = m + 38 * pr + col * 140 * pr;
      const cy = ty + (62 + row * 78) * pr;
      const r0 = 22 * pr;
      const r = r0 * Math.max(0.15, Math.min(1.35, w.load / quarter));
      ctx.lineWidth = pr;
      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.beginPath();
      ctx.arc(cx, cy, r0, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.45)";
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, 2 * Math.PI);
      ctx.stroke();
      const cap = Math.max(w.capacity, 1);
      ctx.strokeStyle = C.point;
      ctx.lineWidth = 2.2 * pr;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx - (w.fy / cap) * r, cy - (w.fx / cap) * r);
      ctx.stroke();
      ctx.font = font(pr, 9);
      ctx.fillStyle = w.surface.name === "Dry" ? C.dim : "#9fd3ff";
      ctx.fillText(`${w.surface.name.toLowerCase()}, ${(w.load / 1000).toFixed(1)} kN`, cx - r0, cy + r0 * 1.35 + 11 * pr);
      // A bar of drive torque (0 to 1500 N m) or brake torque (0 to
      // 2500 N m), and the slip.
      const bx = cx + r0 * 1.35 + 6 * pr;
      ctx.fillStyle = "#232936";
      ctx.fillRect(bx, cy - r0, 8 * pr, 2 * r0);
      const brakes = this.about === "brakes";
      if (w.driven || brakes) {
        const h = Math.max(-1, Math.min(1, brakes ? w.brake / 2500 : w.drive / 1500)) * 2 * r0;
        ctx.fillStyle = brakes ? C.force : C.drive;
        ctx.fillRect(bx, cy + r0 - Math.max(0, h), 8 * pr, Math.abs(h));
      }
      const slip = (w.omega * TYRE.radius) / ground - 1;
      ctx.fillStyle = Math.abs(slip) > 0.2 ? C.force : C.text;
      ctx.fillText(brakes ? `${Math.round(w.brake)} N m` : w.driven ? `${Math.round(w.drive)} N m` : "free", bx + 12 * pr, cy - 6 * pr);
      ctx.fillText(`${slip >= 0 ? "+" : ""}${Math.round(slip * 100)}%`, bx + 12 * pr, cy + 8 * pr);
    });
    // Wheel speeds over the last 8 s, against the car's.
    const gw = Math.min(330 * pr, W * 0.34);
    const gh = 150 * pr;
    const gx = W - m - gw;
    const gy = H - m - gh;
    ctx.fillStyle = C.panel;
    ctx.fillRect(gx, gy, gw, gh);
    const hist = run.history;
    let vmax = 5;
    for (const row of hist) for (let i = 1; i < row.length; i++) vmax = Math.max(vmax, row[i]!);
    const t1 = hist.length > 0 ? hist[hist.length - 1]![0]! : 0;
    const toX = (t: number): number => gx + 8 * pr + ((t - (t1 - 8)) / 8) * (gw - 16 * pr);
    const toY = (v: number): number => gy + gh - 10 * pr - (v / vmax) * (gh - 40 * pr);
    const trace = (j: number, colour: string, width: number): void => {
      ctx.strokeStyle = colour;
      ctx.lineWidth = width * pr;
      ctx.beginPath();
      hist.forEach((row, i) => (i === 0 ? ctx.moveTo(toX(row[0]!), toY(row[j]!)) : ctx.lineTo(toX(row[0]!), toY(row[j]!))));
      ctx.stroke();
    };
    trace(5, "rgba(255,255,255,0.5)", 3);
    const charted = (i: number): boolean => this.about === "brakes" || car.wheels[i]!.driven;
    for (let i = 0; i < 4; i++) if (charted(i)) trace(i + 1, C.wheels[i]!, 1.6);
    ctx.fillStyle = C.text;
    ctx.font = font(pr, 11, "600");
    ctx.fillText(this.about === "brakes" ? "Wheel speeds (km/h at the rim)" : "Driven wheels' speed (km/h at the rim)", gx + 10 * pr, gy + 17 * pr);
    ctx.font = font(pr, 9);
    let lx = gx + 10 * pr;
    ["front L", "front R", "rear L", "rear R"].forEach((name, i) => {
      if (!charted(i)) return;
      ctx.fillStyle = C.wheels[i]!;
      ctx.fillText(name, lx, gy + 30 * pr);
      lx += ctx.measureText(name).width + 10 * pr;
    });
    ctx.fillStyle = C.dim;
    ctx.fillText("car (grey)", lx, gy + 30 * pr);
    ctx.fillText(`top ${(vmax * 3.6).toFixed(0)} km/h`, gx + gw - 70 * pr, gy + gh - 6 * pr);
  }
}
