// What every model of the circular road is drawn with: the ring and its cars,
// and the picture of the last minutes (time across, place up), in which a
// jam is a dark band leaning backwards.

import { C, clamp, css, type Rgb, type Ui } from "./kit.ts";

/** Speed as colour: standing red, slow yellow, fast green-blue. */
const STOPS: Rgb[] = [
  [214, 44, 44],
  [240, 128, 40],
  [236, 200, 70],
  [92, 190, 130],
  [66, 160, 230],
];
export function pace(share: number): Rgb {
  const at = clamp(share, 0, 1) * (STOPS.length - 1);
  const i = Math.min(Math.floor(at), STOPS.length - 2);
  const t = at - i;
  return [0, 1, 2].map((k) => STOPS[i]![k]! * (1 - t) + STOPS[i + 1]![k]! * t) as Rgb;
}
const PACES = Array.from({ length: 65 }, (_, i) => css(pace(i / 64)));
export const paint = (share: number): string => PACES[Math.round(clamp(share, 0, 1) * 64)]!;

/** Where the ring stands on the pane (CSS pixels). */
export interface Ring {
  x: number;
  y: number;
  r: number;
}
export function drawRing(ui: Ui, ring: Ring, wide = 17): void {
  const { ctx, u } = ui;
  ctx.strokeStyle = "#262b36";
  ctx.lineWidth = wide * u;
  ctx.beginPath();
  ctx.arc(ring.x * u, ring.y * u, ring.r * u, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "#3b4252";
  ctx.lineWidth = u;
  for (const d of [-wide / 2, wide / 2]) {
    ctx.beginPath();
    ctx.arc(ring.x * u, ring.y * u, (ring.r + d) * u, 0, Math.PI * 2);
    ctx.stroke();
  }
}
/** A car at a share of the way round (anticlockwise from the right), `long` and `wide` in CSS pixels. */
export function drawCar(ui: Ui, ring: Ring, share: number, long: number, wide: number, colour: string, ringed: string | null = null, braking = false): void {
  const { ctx, u } = ui;
  const a = -share * Math.PI * 2;
  ctx.save();
  ctx.translate((ring.x + ring.r * Math.cos(a)) * u, (ring.y + ring.r * Math.sin(a)) * u);
  ctx.rotate(a - Math.PI / 2);
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.roundRect((-long / 2) * u, (-wide / 2) * u, long * u, wide * u, Math.min(2.5, wide / 3) * u);
  ctx.fill();
  if (long > 7) {
    ctx.fillStyle = "rgba(10, 14, 22, 0.6)";
    ctx.fillRect(long * 0.08 * u, -wide * 0.36 * u, long * 0.17 * u, wide * 0.72 * u);
  }
  if (ringed) {
    ctx.strokeStyle = ringed;
    ctx.lineWidth = 1.6 * u;
    ctx.stroke();
  }
  if (braking) {
    ctx.fillStyle = "#ff3b30";
    ctx.shadowColor = "#ff3b30";
    ctx.shadowBlur = 8 * u;
    ctx.fillRect((-long / 2 - 1.5) * u, (-wide / 2) * u, 2.5 * u, wide * u);
  }
  ctx.restore();
}
/** Which share of the way round a place on the pane is, or null if it is far from the ring. */
export function whereOn(ring: Ring, x: number, y: number, far = 40): number | null {
  const d = Math.hypot(x - ring.x, y - ring.y);
  if (Math.abs(d - ring.r) > far) return null;
  const a = -Math.atan2(y - ring.y, x - ring.x) / (Math.PI * 2);
  return a - Math.floor(a);
}

/** The picture of the last minutes, kept as pixels and pushed along. */
export class History {
  private canvas: OffscreenCanvas;
  private ctx: OffscreenCanvasRenderingContext2D;
  readonly w: number;
  readonly h: number;
  constructor(w = 560, h = 380) {
    this.w = w;
    this.h = h;
    this.canvas = new OffscreenCanvas(w, h);
    this.ctx = this.canvas.getContext("2d")!;
    this.clear();
  }
  clear(): void {
    this.ctx.fillStyle = "#10131a";
    this.ctx.fillRect(0, 0, this.w, this.h);
  }
  /** Moves the past left by so many pixels, leaving room for the present. */
  advance(by: number): void {
    this.ctx.globalCompositeOperation = "copy";
    this.ctx.drawImage(this.canvas, -by, 0);
    this.ctx.globalCompositeOperation = "source-over";
    this.ctx.fillStyle = "#10131a";
    this.ctx.fillRect(this.w - by, 0, by, this.h);
  }
  /** A car's path over the newest strip, from one share of the road to another. */
  path(by: number, from: number, to: number, colour: string, width = 1.6): void {
    const { ctx } = this;
    if (to < from - 0.5) to += 1; // over the seam
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(this.w - by - 0.5, this.h * (1 - from));
    ctx.lineTo(this.w, this.h * (1 - to));
    if (to > 1) {
      ctx.moveTo(this.w - by - 0.5, this.h * (2 - from));
      ctx.lineTo(this.w, this.h * (2 - to));
    }
    ctx.stroke();
  }
  /** One cell of the newest strip. */
  cell(by: number, at: number, size: number, colour: string): void {
    this.ctx.fillStyle = colour;
    this.ctx.fillRect(this.w - by, this.h * (1 - at - size), by, this.h * size + 0.6);
  }
  draw(ui: Ui, x: number, y: number, w: number, h: number, title: string, span: string): void {
    const { ctx, u } = ui;
    ui.box(x, y, w, h);
    ui.text(title, x + 10, y + 17, { size: 11, bold: true });
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.canvas, (x + 22) * u, (y + 26) * u, (w - 32) * u, (h - 44) * u);
    ui.text(span, x + 22, y + h - 6, { size: 9.5, colour: C.dim });
    ui.text("now", x + w - 10, y + h - 6, { size: 9.5, colour: C.dim, align: "right" });
    ctx.save();
    ctx.translate((x + 14) * u, (y + h / 2) * u);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = C.dim;
    ctx.font = `${9.5 * u}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText("once round the road", 0, 0);
    ctx.restore();
  }
}

/**
 * Whether steady traffic stays steady (Wilson and Ward, 2011). A driver's
 * acceleration f depends on the gap, on how fast it is closing and on their
 * own speed; with its slopes there, a small wave in a long line of cars grows
 * when f_v²/2 − f_ċ f_v − f_g is negative. Positive: it dies out.
 */
export function calm(f: (gap: number, opening: number, speed: number) => number, gap: number, speed: number): number {
  const e = 1e-4;
  const g = (f(gap + e, 0, speed) - f(gap - e, 0, speed)) / (2 * e);
  const o = (f(gap, e, speed) - f(gap, -e, speed)) / (2 * e);
  const v = (f(gap, 0, speed + e) - f(gap, 0, speed - e)) / (2 * e);
  return (v * v) / 2 - o * v - g;
}

/** The pane: the ring on the left with room for a panel inside it, two boxes on the right. */
export function layout(ui: Ui): { ring: Ring; inside: number; right: number; width: number; top: number; under: number; low: number } {
  const left = Math.min(ui.h - 26, ui.w * 0.52);
  const r = left / 2 - 26;
  const width = ui.w - left - 24;
  const top = (ui.h - 40) * 0.54;
  return { ring: { x: 8 + left / 2, y: (ui.h - 18) / 2 + 2, r }, inside: Math.min(2 * r - 70, 216), right: left + 14, width, top, under: top + 18, low: ui.h - 40 - top };
}
