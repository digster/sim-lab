/// <reference path="../../../sdk/web/simlab.d.ts" />
// Drawing a bridge over its river, and building on it with the pointer.

import { type Bridge, DESIGNS, type Member, SPAN } from "./bridge.ts";
import { WATER } from "./fall.ts";
import { C, clamp, css, diverging, num, type Params, Plane, Ui } from "./kit.ts";
import { reach, tonnes, type Vehicle } from "./traffic.ts";

/** Joints added by hand land on points a metre apart. */
const GRID = 1;

export class Site {
  readonly plane = new Plane(-4, -8.4, SPAN + 4, 9.4);
  bridge!: Bridge;
  /** Counts changes made by hand. */
  edits = 0;
  private built = "";
  private grab: { x: number; y: number; joint: number } | null = null;
  private at: [number, number] = [0, 0];

  /** Loads the chosen design again when it, or its steel, changes; true when it did. */
  sync(params: Params): boolean {
    const key = `${String(params.design)}:${num(params, "steel", 40)}`;
    if (key === this.built) return false;
    this.built = key;
    this.bridge = (DESIGNS[String(params.design)] ?? DESIGNS["Warren truss"]!)(num(params, "steel", 40));
    this.edits = 0;
    return true;
  }
  reset(): void {
    this.built = "";
  }

  private near(x: number, y: number): number {
    let best = -1;
    let close = 0.8;
    this.bridge.joints.forEach((j, i) => {
      const d = Math.hypot(j.x - x, j.y - y);
      if (d < close) {
        close = d;
        best = i;
      }
    });
    return best;
  }

  /** Drag from joint to joint, or to open air, to add a member (with Alt a cable); Shift-click takes one away. True when the bridge changed. */
  pointer(event: LabPointerEvent, lab: Lab, area: number): boolean {
    const [x, y] = this.plane.at(event.x, event.y);
    this.at = [x, y];
    if (event.kind === "down") {
      if (lab.keys.has("ShiftLeft") || lab.keys.has("ShiftRight")) return this.remove(x, y);
      const joint = this.near(x, y);
      this.grab = joint >= 0 ? { x, y, joint } : null;
    } else if (event.kind === "up" && this.grab) {
      const from = this.grab.joint;
      this.grab = null;
      let to = this.near(x, y);
      const a = this.bridge.joints[from]!;
      if (to < 0) {
        const p = { x: Math.round(x / GRID) * GRID, y: Math.round(y / GRID) * GRID };
        if (Math.hypot(p.x - a.x, p.y - a.y) < 0.9 || p.y < WATER) return false;
        // Joints in the banks are held by the rock.
        const rock = (p.x <= -1 || p.x >= SPAN + 1) && p.y <= 0;
        to = this.bridge.joints.push({ ...p, ...(rock ? { fx: true, fy: true } : {}) }) - 1;
      }
      const { members, joints } = this.bridge;
      if (to === from || members.some((m) => (m.a === from && m.b === to) || (m.a === to && m.b === from))) return false;
      const cable = lab.keys.has("AltLeft") || lab.keys.has("AltRight") || lab.keys.has("KeyC");
      const L = Math.hypot(joints[to]!.x - a.x, joints[to]!.y - a.y);
      if (!cable && L > 9) return false;
      members.push({ a: from, b: to, kind: cable ? "cable" : "steel", area: cable ? area * 0.4 : area });
      this.edits++;
      return true;
    } else if (event.kind === "leave") this.grab = null;
    return false;
  }
  private remove(x: number, y: number): boolean {
    let best = -1;
    let close = 0.5;
    this.bridge.members.forEach((m, i) => {
      if (m.kind === "deck") return;
      const p = this.bridge.joints[m.a]!;
      const q = this.bridge.joints[m.b]!;
      const L2 = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
      const t = clamp(((x - p.x) * (q.x - p.x) + (y - p.y) * (q.y - p.y)) / L2, 0.05, 0.95);
      const d = Math.hypot(p.x + t * (q.x - p.x) - x, p.y + t * (q.y - p.y) - y);
      if (d < close) {
        close = d;
        best = i;
      }
    });
    if (best < 0) return false;
    this.bridge.members.splice(best, 1);
    this.edits++;
    return true;
  }

  /** Sky, banks and water. */
  scene(lab: Lab, ui: Ui, bottom: number): void {
    const { ctx } = ui;
    const p = this.plane;
    p.fit(lab, [6, 62, 6, bottom]);
    const X = (x: number): number => p.x(x);
    const Y = (y: number): number => p.y(y);
    ctx.fillStyle = "#1d3a55";
    ctx.fillRect(0, Y(WATER), lab.width, lab.height);
    ctx.fillStyle = "#262b38";
    for (const side of [0, 1]) {
      const m = (x: number): number => (side ? SPAN - x : x);
      ctx.beginPath();
      ctx.moveTo(side ? lab.width : 0, Y(-0.25));
      ctx.lineTo(X(m(-0.4)), Y(-0.25));
      ctx.lineTo(X(m(0.2)), Y(-3.4));
      ctx.lineTo(X(m(2)), Y(-9));
      ctx.lineTo(X(m(2.4)), lab.height);
      ctx.lineTo(side ? lab.width : 0, lab.height);
      ctx.fill();
    }
    ctx.strokeStyle = "#8a92a4";
    ctx.lineWidth = 0.28 * p.scale;
    ctx.lineCap = "butt";
    ctx.beginPath();
    ctx.moveTo(0, Y(0));
    ctx.lineTo(X(0), Y(0));
    ctx.moveTo(X(SPAN), Y(0));
    ctx.lineTo(lab.width, Y(0));
    ctx.stroke();
    ctx.lineCap = "round";
  }

  /** A member between two points: coloured by its force (blue pushed, red pulled), as bright as it is worked. */
  member(ui: Ui, m: { kind: Member["kind"]; area: number }, ax: number, ay: number, bx: number, by: number, use: number, pulled: boolean, faint = false): void {
    const { ctx } = ui;
    const p = this.plane;
    const s = clamp(use, 0, 1);
    const colour = faint ? "rgba(140,148,164,0.55)" : css(diverging((pulled ? 1 : -1) * Math.sqrt(s)));
    if (m.kind === "deck") {
      ctx.strokeStyle = "#8a92a4";
      ctx.lineWidth = 0.34 * p.scale;
      ctx.beginPath();
      ctx.moveTo(p.x(ax), p.y(ay));
      ctx.lineTo(p.x(bx), p.y(by));
      ctx.stroke();
    }
    ctx.strokeStyle = colour;
    ctx.lineWidth = Math.max(ui.u, (m.kind === "cable" ? 0.07 : m.kind === "deck" ? 0.16 : 0.055 + 0.022 * Math.sqrt(m.area)) * p.scale);
    ctx.beginPath();
    ctx.moveTo(p.x(ax), p.y(ay));
    ctx.lineTo(p.x(bx), p.y(by));
    ctx.stroke();
  }
  joint(ui: Ui, x: number, y: number, held: boolean): void {
    const { ctx } = ui;
    const p = this.plane;
    ctx.fillStyle = held ? C.warning : "#e8ebf2";
    ctx.beginPath();
    ctx.arc(p.x(x), p.y(y), 0.17 * p.scale, 0, 7);
    ctx.fill();
  }
  /** The member being drawn with the pointer. */
  sketch(ui: Ui): void {
    if (!this.grab) return;
    const { ctx, u } = ui;
    const a = this.bridge.joints[this.grab.joint]!;
    const to = this.near(...this.at);
    const b = to >= 0 ? this.bridge.joints[to]! : { x: Math.round(this.at[0] / GRID) * GRID, y: Math.round(this.at[1] / GRID) * GRID };
    const L = Math.hypot(a.x - b.x, a.y - b.y);
    ctx.strokeStyle = L > 9 ? C.critical : C.warning;
    ctx.setLineDash([5 * u, 4 * u]);
    ctx.lineWidth = 2 * u;
    ctx.beginPath();
    ctx.moveTo(this.plane.x(a.x), this.plane.y(a.y));
    ctx.lineTo(this.plane.x(b.x), this.plane.y(b.y));
    ctx.stroke();
    ctx.setLineDash([]);
    ui.text(`${L.toFixed(1)} m`, this.plane.x((a.x + b.x) / 2) / u + 8, this.plane.y((a.y + b.y) / 2) / u, { size: 10 });
  }
  /** A vehicle whose body's middle is at (x, y), tilted by t, with wheels at the given hubs. */
  vehicle(ui: Ui, v: Vehicle, x: number, y: number, t: number, hubs: [number, number][], middle: number): void {
    const { ctx, u } = ui;
    const p = this.plane;
    const s = p.scale;
    ctx.save();
    ctx.translate(p.x(x), p.y(y));
    ctx.rotate(-t);
    ctx.fillStyle = v.colour;
    const front = middle + v.nose;
    const back = middle - reach(v) - v.tail;
    const low = 0.05;
    ctx.beginPath();
    if (reach(v) < 4 && v.tall < 2) {
      ctx.moveTo(back * s, -low * s);
      ctx.lineTo(back * s, -0.75 * s);
      ctx.lineTo((back + 0.7) * s, -1.15 * s);
      ctx.lineTo((front - 1.7) * s, -1.15 * s);
      ctx.lineTo((front - 0.9) * s, -0.7 * s);
      ctx.lineTo(front * s, -0.6 * s);
      ctx.lineTo(front * s, -low * s);
    } else {
      const cab = Math.min(2.2, (front - back) * 0.4);
      ctx.roundRect((front - cab) * s, -Math.min(v.tall, 2.6) * s, cab * s, (Math.min(v.tall, 2.6) - low) * s, 0.2 * s);
      ctx.roundRect(back * s, -v.tall * s + 0.25 * s, (front - cab - 0.2 - back) * s, (v.tall - low - 0.25) * s, 0.12 * s);
    }
    ctx.fill();
    ctx.restore();
    for (const [hx, hy] of hubs) {
      ctx.fillStyle = "#11131a";
      ctx.strokeStyle = "#aab2c4";
      ctx.lineWidth = 1.5 * u;
      ctx.beginPath();
      ctx.arc(p.x(hx), p.y(hy), 0.48 * s, 0, 7);
      ctx.fill();
      ctx.stroke();
    }
    ui.text(`${tonnes(v).toFixed(tonnes(v) < 10 ? 1 : 0)} t`, p.x(x) / u, (p.y(y) - (v.tall + 0.7) * s) / u, { size: 11, align: "center", bold: true });
  }
  legend(ui: Ui, y: number): void {
    ui.legend(12, y, [["pulled", css(diverging(0.95))], ["pushed", css(diverging(-0.95))], ["hardly worked", css(diverging(0))]]);
  }
}
