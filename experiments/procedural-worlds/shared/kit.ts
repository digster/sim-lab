/// <reference path="../../../sdk/web/simlab.d.ts" />
// The kit: small things many sketches need (seeded random numbers, colour
// ramps, a 2D view that pans and zooms, panels, bars and line charts).
//
// This file is copied into each experiment that uses it, because an
// experiment can only list its own shared files. The original is
// experiments/destruction/shared/kit.ts: change that one, then run
// scripts/sync-kit.sh. A test fails when a copy differs.

export type Params = Record<string, number | boolean | string>;
export type Rgb = [number, number, number];

/** The dark surface every sketch draws on, its text, and the series colours (in this fixed order; neighbours stay apart for colour-blind readers). */
export const C = {
  bg: "#14171f",
  panel: "rgba(16, 19, 26, 0.88)",
  text: "rgba(228, 232, 240, 0.95)",
  dim: "rgba(160, 168, 184, 0.9)",
  grid: "rgba(255, 255, 255, 0.09)",
  line: "#3a4150",
  blue: "#338ced",
  orange: "#e76624",
  aqua: "#00a888",
  yellow: "#d28e05",
  magenta: "#e24d8b",
  green: "#0aac23",
  violet: "#9887ef",
  red: "#eb6263",
  good: "#0aac23",
  warning: "#fbb315",
  critical: "#dc3c3d",
};
export const SERIES = [C.blue, C.orange, C.aqua, C.yellow, C.magenta, C.green, C.violet, C.red];

// ---------------------------------------------------------------- numbers

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** A numeric parameter, or the fallback when the algorithm does not have it. */
export function num(params: Params, name: string, fallback = 0): number {
  const v = Number(params[name]);
  return params[name] === undefined || !Number.isFinite(v) ? fallback : v;
}

/** A seeded random number generator (mulberry32): the same seed, the same run. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A normally distributed number (mean 0, deviation 1) from a uniform generator. */
export function gaussian(rand: () => number): number {
  return Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
}

// ---------------------------------------------------------------- colour

/** A colour from stops spread evenly over 0..1. */
function stops(list: readonly Rgb[], t: number): Rgb {
  const s = clamp(Number.isFinite(t) ? t : 0, 0, 1) * (list.length - 1);
  const i = Math.min(Math.floor(s), list.length - 2);
  const a = list[i]!;
  const b = list[i + 1]!;
  const f = s - i;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}
const VIRIDIS: Rgb[] = [[68, 1, 84], [71, 44, 122], [59, 81, 139], [44, 113, 142], [33, 144, 141], [39, 173, 129], [92, 200, 99], [170, 220, 50], [253, 231, 37]];
const DIVERGING: Rgb[] = [[60, 150, 255], [70, 110, 180], [82, 86, 96], [180, 90, 80], [255, 104, 84]];
const HEAT: Rgb[] = [[24, 24, 34], [70, 20, 24], [150, 28, 14], [222, 74, 12], [252, 150, 30], [255, 220, 110], [255, 252, 225]];
/** A magnitude, 0..1 (perceptually even, dark to light). */
export const ramp = (t: number): Rgb => stops(VIRIDIS, t);
/** A signed value, −1..1: blue, grey, red. */
export const diverging = (t: number): Rgb => stops(DIVERGING, 0.5 + 0.5 * t);
/** Glowing heat, 0..1: black, red, orange, yellow, white. */
export const heat = (t: number): Rgb => stops(HEAT, t);
export const css = (c: readonly number[], alpha = 1): string => `rgba(${Math.round(c[0]!)}, ${Math.round(c[1]!)}, ${Math.round(c[2]!)}, ${alpha})`;
export function hex(colour: string): Rgb {
  const v = parseInt(colour.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

// ---------------------------------------------------------------- a 2D view

/** World coordinates (y up) fitted into the pane, with drag to pan and scroll to zoom. */
export class Plane {
  /** The world box to keep in view. */
  box: [number, number, number, number];
  zoom = 1;
  panX = 0;
  panY = 0;
  scale = 1;
  private cx = 0;
  private cy = 0;
  private dragging: { x: number; y: number } | null = null;

  constructor(x0: number, y0: number, x1: number, y1: number) {
    this.box = [x0, y0, x1, y1];
  }

  /** Fits the box into the pane, less the given margins (CSS pixels: left, top, right, bottom). */
  fit(lab: Lab, margins: [number, number, number, number] = [0, 0, 0, 0]): void {
    const u = lab.pixelRatio;
    const [l, t, r, b] = margins.map((m) => m * u) as [number, number, number, number];
    const [x0, y0, x1, y1] = this.box;
    const w = Math.max(lab.width - l - r, 10);
    const h = Math.max(lab.height - t - b, 10);
    this.scale = Math.min(w / (x1 - x0), h / (y1 - y0)) * this.zoom;
    this.cx = l + w / 2 - ((x0 + x1) / 2 + this.panX) * this.scale;
    this.cy = t + h / 2 + ((y0 + y1) / 2 + this.panY) * this.scale;
  }
  x(wx: number): number {
    return this.cx + wx * this.scale;
  }
  y(wy: number): number {
    return this.cy - wy * this.scale;
  }
  /** The world point under a pixel. */
  at(px: number, py: number): [number, number] {
    return [(px - this.cx) / this.scale, (this.cy - py) / this.scale];
  }
  /** Pan and zoom; returns whether the event was used. */
  pointer(event: LabPointerEvent): boolean {
    if (event.kind === "wheel") {
      this.zoom = clamp(this.zoom * Math.exp(-(event.delta ?? 0) * 0.0012), 0.3, 40);
      return true;
    }
    if (event.kind === "down") this.dragging = { x: event.x, y: event.y };
    else if (event.kind === "up" || event.kind === "leave") this.dragging = null;
    else if (this.dragging) {
      this.panX -= (event.x - this.dragging.x) / this.scale;
      this.panY += (event.y - this.dragging.y) / this.scale;
      this.dragging = { x: event.x, y: event.y };
      return true;
    }
    return false;
  }
}

// ---------------------------------------------------------------- panels and charts

export interface Series {
  name: string;
  colour: string;
  /** x and y values, in order of x. */
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  /** How many of them to use (default all). */
  n?: number;
  width?: number;
  dots?: boolean;
}
export interface Axis {
  min: number;
  max: number;
  /** A logarithmic axis (both ends above zero). */
  log?: boolean;
  format?: (v: number) => string;
}
export interface ChartSpec {
  title: string;
  series: Series[];
  x: Axis;
  y: Axis;
  /** Written after the last x tick, e.g. "s". */
  unit?: string;
  /** Dashed horizontal lines with a name. */
  limits?: { y: number; name: string }[];
}

/** A short number: 1234 → 1,234; 0.01234 → 0.012; 2.5e-7 → 2.5e-7. */
export function short(v: number): string {
  const a = Math.abs(v);
  if (!Number.isFinite(v)) return "–";
  if (a === 0) return "0";
  if (a >= 1e6 || a < 1e-3) return v.toExponential(a >= 1e6 ? 1 : 0).replace("e+", "e");
  if (a >= 100) return Math.round(v).toLocaleString("en-GB");
  if (a >= 10) return String(Math.round(v * 10) / 10);
  if (a >= 1) return String(Math.round(v * 100) / 100);
  return String(Math.round(v * 1000) / 1000);
}

function ticks(axis: Axis, count: number): number[] {
  if (axis.log) {
    const a = Math.ceil(Math.log10(axis.min) - 1e-9);
    const b = Math.floor(Math.log10(axis.max) + 1e-9);
    const step = Math.max(1, Math.ceil((b - a) / count));
    const out: number[] = [];
    for (let e = a; e <= b; e += step) out.push(10 ** e);
    return out;
  }
  const span = axis.max - axis.min;
  if (!(span > 0)) return [];
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw - 1e-12)!;
  const out: number[] = [];
  for (let v = Math.ceil(axis.min / step - 1e-9) * step; v <= axis.max + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-6 ? 0 : v);
  return out;
}

/** Text, panels, bars and charts, measured in CSS pixels whatever the display. */
export class Ui {
  readonly ctx: OffscreenCanvasRenderingContext2D;
  /** Device pixels per CSS pixel, and the pane's size in CSS pixels. */
  readonly u: number;
  readonly w: number;
  readonly h: number;
  private pointer: { x: number; y: number; inside: boolean };

  constructor(ctx: OffscreenCanvasRenderingContext2D, lab: Lab) {
    this.ctx = ctx;
    this.u = lab.pixelRatio;
    this.w = lab.width / this.u;
    this.h = lab.height / this.u;
    this.pointer = { x: lab.pointer.x / this.u, y: lab.pointer.y / this.u, inside: lab.pointer.inside };
  }

  /** Clears the pane to the background and returns the UI for this frame. */
  static begin(lab: Lab, background: string = C.bg): Ui {
    const ctx = lab.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, lab.width, lab.height);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    return new Ui(ctx, lab);
  }

  text(s: string, x: number, y: number, o: { size?: number; colour?: string; align?: CanvasTextAlign; bold?: boolean } = {}): number {
    const { ctx, u } = this;
    ctx.font = `${o.bold ? "600 " : ""}${(o.size ?? 11) * u}px system-ui, sans-serif`;
    ctx.fillStyle = o.colour ?? C.text;
    ctx.textAlign = o.align ?? "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(s, x * u, y * u);
    return ctx.measureText(s).width / u;
  }

  box(x: number, y: number, w: number, h: number, colour: string = C.panel, radius = 4): void {
    const { ctx, u } = this;
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.roundRect(x * u, y * u, w * u, h * u, radius * u);
    ctx.fill();
  }

  /** A panel of a title, a dim second line and rows of text (a string, or a name and its value). Returns its bottom edge. */
  panel(x: number, y: number, w: number, title: string, subtitle: string, rows: (string | [string, string] | [string, string, string])[] = []): number {
    const h = 22 + (subtitle ? 14 : 0) + rows.length * 14 + (rows.length ? 5 : 0);
    this.box(x, y, w, h);
    let at = y + 16;
    this.text(title, x + 9, at, { size: 12, bold: true });
    if (subtitle) {
      at += 14;
      this.text(subtitle, x + 9, at, { size: 10, colour: C.dim });
    }
    at += 3;
    for (const row of rows) {
      at += 14;
      if (typeof row === "string") {
        this.text(row, x + 9, at, { size: 10.5, colour: C.dim });
        continue;
      }
      let left = x + 9;
      if (row[2]) {
        this.box(left, at - 8, 8, 8, row[2], 2);
        left += 13;
      }
      this.text(row[0], left, at, { size: 10.5, colour: C.dim });
      this.text(row[1], x + w - 9, at, { size: 10.5, align: "right" });
    }
    return y + h;
  }

  /** Coloured keys in a row: what each colour means. */
  legend(x: number, y: number, items: [string, string][]): void {
    let at = x;
    for (const [name, colour] of items) {
      this.box(at, y - 7, 10, 7, colour, 2);
      at += 14 + this.text(name, at + 14, y, { size: 10, colour: C.dim }) + 10;
    }
  }

  /** One horizontal bar (value 0..1) with its name above and its number at the right. */
  bar(x: number, y: number, w: number, name: string, value: string, share: number, colour: string): void {
    this.text(name, x, y, { size: 10, colour: C.dim });
    this.text(value, x + w, y, { size: 10, align: "right" });
    this.box(x, y + 4, w, 4, "rgba(255,255,255,0.07)", 2);
    if (share > 0) this.box(x, y + 4, Math.max(2, w * clamp(share, 0, 1)), 4, colour, 2);
  }

  /** The line at the foot of the pane that says what the pointer and keys do. */
  hint(s: string): void {
    this.text(s, this.w / 2, this.h - 8, { size: 10, colour: "rgba(160,168,184,0.7)", align: "center" });
  }

  /** A line chart in a panel, with a crosshair that reads the series under the pointer. */
  chart(x: number, y: number, w: number, h: number, spec: ChartSpec): void {
    const { ctx, u } = this;
    this.box(x, y, w, h);
    this.text(spec.title, x + 9, y + 15, { size: 11, bold: true });
    const named = spec.series.filter((s) => s.name);
    const top = y + (named.length > 1 ? 36 : 24);
    if (named.length > 1) this.legend(x + 9, y + 29, named.map((s) => [s.name, s.colour]));
    const fy = spec.y.format ?? short;
    const fx = spec.x.format ?? short;
    const yt = ticks(spec.y, Math.max(2, Math.floor((h - 40) / 26)));
    ctx.font = `${9.5 * u}px system-ui, sans-serif`;
    const gutter = Math.max(14, ...yt.map((v) => ctx.measureText(fy(v)).width / u)) + 6;
    const L = x + 8 + gutter;
    const R = x + w - 10;
    const T = top + 4;
    const B = y + h - 20;
    const to = (axis: Axis, v: number): number => (axis.log ? Math.log(Math.max(v, axis.min) / axis.min) / Math.log(axis.max / axis.min) : (v - axis.min) / (axis.max - axis.min || 1));
    const X = (v: number): number => L + (R - L) * to(spec.x, v);
    const Y = (v: number): number => B - (B - T) * to(spec.y, v);
    ctx.lineWidth = u;
    ctx.strokeStyle = C.grid;
    ctx.beginPath();
    for (const v of yt) {
      ctx.moveTo(L * u, Y(v) * u);
      ctx.lineTo(R * u, Y(v) * u);
    }
    ctx.stroke();
    for (const v of yt) this.text(fy(v), L - 5, Y(v) + 3, { size: 9.5, colour: C.dim, align: "right" });
    const xt = ticks(spec.x, Math.max(2, Math.floor((R - L) / 44)));
    // From the right, so the one with the unit always fits; a label that would touch it is left out.
    let free = Infinity;
    for (let i = xt.length - 1; i >= 0; i--) {
      const last = i === xt.length - 1;
      const label = fx(xt[i]!) + (last && spec.unit ? ` ${spec.unit}` : "");
      ctx.font = `${9.5 * u}px system-ui, sans-serif`;
      const w = ctx.measureText(label).width / u;
      const right = Math.min(X(xt[i]!) + w / 2, R + 4);
      if (right > free) continue;
      this.text(label, right, B + 13, { size: 9.5, colour: C.dim, align: "right" });
      free = right - w - 6;
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(L * u, (T - 3) * u, (R - L + 2) * u, (B - T + 5) * u);
    ctx.clip();
    for (const l of spec.limits ?? []) {
      ctx.setLineDash([6 * u, 4 * u]);
      ctx.strokeStyle = C.dim;
      ctx.lineWidth = 1.2 * u;
      ctx.beginPath();
      ctx.moveTo(L * u, Y(l.y) * u);
      ctx.lineTo(R * u, Y(l.y) * u);
      ctx.stroke();
      ctx.setLineDash([]);
      this.text(l.name, R - 2, Y(l.y) - 3, { size: 9, colour: C.dim, align: "right" });
    }
    for (const s of spec.series) {
      const n = Math.min(s.n ?? s.x.length, s.x.length, s.y.length);
      ctx.strokeStyle = s.colour;
      ctx.fillStyle = s.colour;
      ctx.lineWidth = (s.width ?? 2) * u;
      if (s.dots) {
        for (let i = 0; i < n; i++) {
          ctx.beginPath();
          ctx.arc(X(s.x[i]!) * u, Y(s.y[i]!) * u, (s.width ?? 2.5) * u, 0, 7);
          ctx.fill();
        }
        continue;
      }
      // At most about two points a pixel: long histories stay cheap to draw.
      const step = Math.max(1, Math.floor(n / ((R - L) * 2)));
      ctx.beginPath();
      let pen = false;
      for (let i = 0; i < n; i += step) {
        const v = s.y[i]!;
        if (!Number.isFinite(v)) {
          pen = false;
          continue;
        }
        if (pen) ctx.lineTo(X(s.x[i]!) * u, Y(v) * u);
        else ctx.moveTo(X(s.x[i]!) * u, Y(v) * u);
        pen = true;
      }
      ctx.stroke();
    }
    ctx.restore();
    // The crosshair: the nearest point of each series under the pointer.
    const p = this.pointer;
    if (!p.inside || p.x < L || p.x > R || p.y < T || p.y > B) return;
    const f = (p.x - L) / (R - L);
    const vx = spec.x.log ? spec.x.min * (spec.x.max / spec.x.min) ** f : lerp(spec.x.min, spec.x.max, f);
    const rows: [string, string, string][] = [];
    for (const s of spec.series) {
      const n = Math.min(s.n ?? s.x.length, s.x.length, s.y.length);
      let best = -1;
      let near = Infinity;
      for (let i = 0; i < n; i++) {
        const d = Math.abs(s.x[i]! - vx);
        if (d < near) {
          near = d;
          best = i;
        }
      }
      if (best >= 0) rows.push([s.name || spec.title, fy(s.y[best]!), s.colour]);
    }
    ctx.strokeStyle = C.dim;
    ctx.lineWidth = u;
    ctx.beginPath();
    ctx.moveTo(p.x * u, T * u);
    ctx.lineTo(p.x * u, B * u);
    ctx.stroke();
    if (rows.length) {
      const tw = 128;
      const tx = clamp(p.x + 10, 2, this.w - tw - 2);
      this.box(tx, clamp(p.y - 40, 2, this.h), tw, 24 + rows.length * 14, "rgba(30,34,44,0.97)");
      let ty = clamp(p.y - 40, 2, this.h) + 14;
      this.text(`${fx(vx)}${spec.unit ? ` ${spec.unit}` : ""}`, tx + 8, ty, { size: 10, colour: C.dim });
      for (const r of rows) {
        ty += 14;
        this.box(tx + 8, ty - 7, 7, 7, r[2], 2);
        this.text(r[0].slice(0, 14), tx + 19, ty, { size: 10, colour: C.dim });
        this.text(r[1], tx + tw - 8, ty, { size: 10, align: "right" });
      }
    }
  }
}
