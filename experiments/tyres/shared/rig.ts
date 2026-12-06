/// <reference path="../../../sdk/web/simlab.d.ts" />
// The tyre test rig every Tyre Models algorithm shares. A tyre rolls on a
// road at a set load while the rig sweeps its slip: the slip angle (the
// wheel turned against its travel), the slip ratio (the wheel spinning
// faster or slower than it rolls), or a slip angle while braking or driving
// at a set slip ratio. Three views:
//
// - left, the contact patch from above (the wheel heads up the screen): the
//   travel direction, the force on the tyre, and, for models that have them,
//   the tread's bristles (green where they grip, orange where they slide);
// - top right, force against slip: the model's steady curve at three loads
//   (or, while combining, at four slip ratios), the working point and its
//   recent path (a dynamic model's point leaves the curve);
// - bottom right, the friction circle: lateral against longitudinal force,
//   the most the model gives in each direction, and the working point.
//
// Press on the force plot to hold the slip there (drag to move it); R
// sweeps again. Each algorithm's model.ts supplies a TyreModel.

import { surface, type Surface, TYRE } from "./tyre.ts";

export type Params = Lab["params"];

/** What the rig asks a model for. */
export interface RigInput {
  /** Slip angle (rad). */
  alpha: number;
  /** Slip ratio κ = (ωR − v) / v. */
  kappa: number;
  /** Vertical load (N). */
  load: number;
  surface: Surface;
  /** The road's speed under the wheel (m/s). */
  speed: number;
}

/** One bristle of the tread: where it is along the patch (m, + towards the
 * front) and how far its tip is displaced (m, x forward, y left). */
export interface Bristle {
  x: number;
  dx: number;
  dy: number;
  sliding: boolean;
}

export interface RigOutput {
  /** Longitudinal and lateral force on the tyre (N). */
  fx: number;
  fy: number;
  /** Self-aligning torque (N m), for models that have one. */
  mz?: number;
  /** The tread, for models that have one. */
  bristles?: Bristle[];
  /** Half the contact length (m), for drawing the patch. */
  halfLength?: number;
  /** Share of the patch that slides (0..1), for models that know. */
  sliding?: number;
}

export interface TyreModel {
  /** The force once everything has settled: the curves. */
  steady(input: RigInput, params: Params): RigOutput;
  /** The force now, for models with a state of their own (integrated over dt). */
  step?(input: RigInput, dt: number, params: Params): RigOutput;
  reset?(): void;
  /** An optional comparison curve, drawn dashed at the set load: the force
   * along the plot's axis for this input, or null to draw none. */
  reference?(input: RigInput, params: Params): { label: string; force: number } | null;
}

/** A number parameter, or the fallback. */
export function num(p: Params, name: string, fallback: number): number {
  const v = p[name];
  return typeof v === "number" ? v : fallback;
}

const DEG = Math.PI / 180;
/** Seconds for one sweep back and forth. */
const PERIOD = 8;
/** Sweep amplitudes and plot ranges. */
const ALPHA_SWEEP = 16 * DEG;
const ALPHA_RANGE = 20 * DEG;
const KAPPA_SWEEP = 0.5;
const KAPPA_RANGE = 0.6;
/** Physics step for models with a state (s). */
const STEP = 0.001;
/** Bristle deflections are drawn this many times larger than the patch. */
const MAGNIFY = 5;
/** Seconds of working-point history drawn. */
const TRAIL = 2.5;

const C = {
  background: "#0f1117",
  panel: "#151922",
  grid: "#232936",
  axis: "#3a4254",
  text: "rgba(205, 210, 222, 0.9)",
  dim: "rgba(160, 168, 184, 0.75)",
  curves: ["#5b8def", "#e8ecf4", "#f2a65a", "#c77dff"],
  point: "#ffd166",
  force: "#ff5d73",
  travel: "#9fb3c8",
  grip: "#5bd6a0",
  slide: "#ff8c42",
  tyre: "#2b313d",
};

interface Layout {
  pr: number;
  patch: { x: number; y: number; w: number; h: number };
  plot: { x: number; y: number; w: number; h: number };
  circle: { x: number; y: number; size: number };
  readout: { x: number; y: number };
}

function layout(lab: Lab): Layout {
  const pr = lab.pixelRatio;
  const m = 14 * pr;
  const w = lab.width;
  const h = lab.height;
  const leftW = Math.round(w * 0.34);
  const rightX = leftW + m;
  const rightW = w - rightX - m;
  const plotH = Math.round((h - 3 * m) * 0.56);
  const circleSize = Math.min(h - plotH - 3 * m, rightW * 0.5);
  return {
    pr,
    patch: { x: m, y: m, w: leftW - m, h: h - 2 * m },
    plot: { x: rightX, y: m, w: rightW, h: plotH },
    circle: { x: rightX, y: plotH + 2 * m, size: circleSize },
    readout: { x: rightX + circleSize + 2 * m, y: plotH + 2 * m },
  };
}

/** The plot's curves area inside its panel: a header band above, labels below. */
function plotArea(L: Layout): { x: number; y: number; w: number; h: number } {
  const { x, y, w, h } = L.plot;
  const pr = L.pr;
  return { x: x + 8 * pr, y: y + 44 * pr, w: w - 16 * pr, h: h - 44 * pr - 22 * pr };
}

/** A round step for about `target` grid lines across `range`. */
function niceStep(range: number, target: number): number {
  const raw = range / target;
  const p = 10 ** Math.floor(Math.log10(raw));
  for (const f of [1, 2, 2.5, 5, 10]) if (raw <= f * p) return f * p;
  return 10 * p;
}

function arrow(ctx: OffscreenCanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, colour: string, width: number): void {
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (len < 1) return;
  const ux = (x1 - x0) / len;
  const uy = (y1 - y0) / len;
  const head = Math.min(len * 0.4, width * 4.5);
  ctx.strokeStyle = colour;
  ctx.fillStyle = colour;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1 - ux * head * 0.8, y1 - uy * head * 0.8);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x1 - ux * head - uy * head * 0.5, y1 - uy * head + ux * head * 0.5);
  ctx.lineTo(x1 - ux * head + uy * head * 0.5, y1 - uy * head - ux * head * 0.5);
  ctx.closePath();
  ctx.fill();
}

function font(pr: number, size: number, weight = ""): string {
  return `${weight} ${Math.round(size * pr)}px -apple-system, system-ui, sans-serif`.trim();
}

/** The sketch functions for a tyre model (each algorithm's main.ts exports these). */
export function rig(model: TyreModel): {
  setup: (lab: Lab) => void;
  draw: (lab: Lab) => void;
  pointer: (event: LabPointerEvent, lab: Lab) => void;
  key: (event: LabKeyEvent, lab: Lab) => void;
} {
  let time = 0;
  /** The slip held by the pointer (rad or ratio, on the plot's axis), or null while sweeping. */
  let held: number | null = null;
  let dragging = false;
  let trail: { t: number; x: number; y: number; fx: number; fy: number }[] = [];
  let curvesKey = "";
  let curves: { label: string; points: [number, number][] }[] = [];
  let reference: { label: string; points: [number, number][] } | null = null;
  let envelope: [number, number][] = [];
  let fmax = 1;
  let peakLogged = "";
  let last: RigOutput = { fx: 0, fy: 0 };
  let lastInput: RigInput | null = null;

  const sweepMode = (p: Params): string => String(p.sweep ?? "Slip angle");
  const axisOf = (p: Params): "alpha" | "kappa" => (sweepMode(p) === "Slip ratio" ? "kappa" : "alpha");

  /** The rig's input at time t (or held). */
  function input(p: Params, t: number): RigInput {
    const mode = sweepMode(p);
    const phase = Math.sin((2 * Math.PI * t) / PERIOD);
    let alpha = 0;
    let kappa = 0;
    if (mode === "Slip ratio") kappa = held ?? KAPPA_SWEEP * phase;
    else {
      alpha = held ?? (mode === "Hold" ? 4 * DEG : ALPHA_SWEEP * phase);
      if (mode === "Combined") kappa = num(p, "slipRatio", 0.1);
    }
    return { alpha, kappa, load: num(p, "load", 4000), surface: surface(p.surface), speed: num(p, "speed", 20) };
  }

  /** The steady curves, the envelope and the force scale, when the parameters change. */
  function prepare(p: Params): void {
    const key = JSON.stringify(p);
    if (key === curvesKey) return;
    curvesKey = key;
    const base = input(p, 0);
    const axis = axisOf(p);
    const combined = sweepMode(p) === "Combined";
    const families: { label: string; load: number; kappa: number }[] = combined
      ? [0, 0.05, 0.1, 0.2].map((k) => ({ label: `κ ${Math.round(k * 100)}%`, load: base.load, kappa: k }))
      : [0.5, 1, 1.5].map((f) => ({ label: `${((base.load * f) / 1000).toFixed(1)} kN`, load: base.load * f, kappa: 0 }));
    fmax = 1;
    curves = families.map(({ label, load, kappa }) => {
      const points: [number, number][] = [];
      const range = axis === "alpha" ? ALPHA_RANGE : KAPPA_RANGE;
      for (let i = 0; i <= 200; i++) {
        const x = -range + (2 * range * i) / 200;
        const out = model.steady(
          axis === "alpha" ? { ...base, load, alpha: x, kappa } : { ...base, load, alpha: 0, kappa: x },
          p,
        );
        const y = axis === "alpha" ? out.fy : out.fx;
        points.push([x, y]);
        fmax = Math.max(fmax, Math.abs(y), Math.abs(out.fx), Math.abs(out.fy));
      }
      return { label, points };
    });
    // The model's comparison curve, if it has one.
    reference = null;
    if (model.reference && !combined) {
      const points: [number, number][] = [];
      const range = axis === "alpha" ? ALPHA_RANGE : KAPPA_RANGE;
      let label = "";
      for (let i = 0; i <= 200; i++) {
        const x = -range + (2 * range * i) / 200;
        const ref = model.reference(axis === "alpha" ? { ...base, alpha: x, kappa: 0 } : { ...base, alpha: 0, kappa: x }, p);
        if (!ref) break;
        label = ref.label;
        points.push([x, ref.force]);
      }
      if (points.length > 0) reference = { label, points };
    }
    // The friction circle: the largest force in each direction of slip, at
    // the set load.
    envelope = [];
    for (let i = 0; i < 72; i++) {
      const phi = (2 * Math.PI * i) / 72;
      let best: [number, number] = [0, 0];
      for (let j = 1; j <= 60; j++) {
        const s = (j / 60) * 1.2;
        const out = model.steady({ ...base, kappa: s * Math.cos(phi), alpha: Math.atan(s * Math.sin(phi)) }, p);
        if (Math.hypot(out.fx, out.fy) > Math.hypot(best[0], best[1])) best = [out.fx, out.fy];
      }
      envelope.push(best);
      fmax = Math.max(fmax, Math.hypot(best[0], best[1]));
    }
    fmax *= 1.12;
    // Log the peak of the set-load curve once per parameter set.
    const mid = curves[combined ? 0 : 1]!;
    let peak: [number, number] = [0, 0];
    for (const pt of mid.points) if (pt[0] > 0 && pt[1] > peak[1]) peak = pt;
    const text =
      axis === "alpha"
        ? `peak lateral force ${(peak[1] / 1000).toFixed(2)} kN at ${(peak[0] / DEG).toFixed(1)}° slip angle (load ${(base.load / 1000).toFixed(1)} kN, ${base.surface.name.toLowerCase()})`
        : `peak longitudinal force ${(peak[1] / 1000).toFixed(2)} kN at ${(peak[0] * 100).toFixed(0)}% slip (load ${(base.load / 1000).toFixed(1)} kN, ${base.surface.name.toLowerCase()})`;
    if (text !== peakLogged) {
      peakLogged = text;
      console.log(`tyre: ${text}`);
    }
  }

  function drawPlot(ctx: OffscreenCanvasRenderingContext2D, L: Layout, p: Params): void {
    const pr = L.pr;
    const panel = L.plot;
    const { x, y, w, h } = plotArea(L);
    const axis = axisOf(p);
    const range = axis === "alpha" ? ALPHA_RANGE : KAPPA_RANGE;
    const toX = (s: number): number => x + ((s + range) / (2 * range)) * w;
    const toY = (f: number): number => y + h / 2 - (f / fmax) * (h / 2);
    ctx.fillStyle = C.panel;
    ctx.fillRect(panel.x, panel.y, panel.w, panel.h);
    // Grid: every 5° (or 10% slip) and a round number of kN; the end labels
    // are left off so none is cut by the panel's edge.
    ctx.lineWidth = pr;
    ctx.font = font(pr, 10);
    ctx.fillStyle = C.dim;
    const sStep = axis === "alpha" ? 5 * DEG : 0.1;
    const lines = Math.floor(range / sStep + 1e-9);
    for (let i = -lines; i <= lines; i++) {
      const s = i * sStep;
      ctx.strokeStyle = i === 0 ? C.axis : C.grid;
      ctx.beginPath();
      ctx.moveTo(toX(s), y);
      ctx.lineTo(toX(s), y + h);
      ctx.stroke();
      if (Math.abs(i) === lines) continue;
      const label = axis === "alpha" ? `${Math.round(s / DEG)}°` : `${Math.round(s * 100)}%`;
      ctx.textAlign = "center";
      ctx.fillText(label, toX(s), y + h + 14 * pr);
      ctx.textAlign = "left";
    }
    const fStep = niceStep(fmax, 4);
    for (let f = -Math.floor(fmax / fStep) * fStep; f <= fmax; f += fStep) {
      ctx.strokeStyle = Math.abs(f) < 1e-9 ? C.axis : C.grid;
      ctx.beginPath();
      ctx.moveTo(x, toY(f));
      ctx.lineTo(x + w, toY(f));
      ctx.stroke();
      if (Math.abs(f) > 1e-9) ctx.fillText(`${(f / 1000).toFixed(fStep < 1000 ? 1 : 0)} kN`, x + 4 * pr, toY(f) - 3 * pr);
    }
    // Curves; the set load brightest (while combining, all alike).
    const combined = sweepMode(p) === "Combined";
    const highlighted = combined ? -1 : 1;
    curves.forEach((curve, i) => {
      ctx.strokeStyle = C.curves[i % C.curves.length]!;
      ctx.globalAlpha = i === highlighted || combined ? 1 : 0.55;
      ctx.lineWidth = (i === highlighted ? 2.2 : 1.5) * pr;
      ctx.beginPath();
      curve.points.forEach(([s, f], j) => (j === 0 ? ctx.moveTo(toX(s), toY(f)) : ctx.lineTo(toX(s), toY(f))));
      ctx.stroke();
      ctx.globalAlpha = 1;
    });
    if (reference) {
      ctx.strokeStyle = C.curves[3]!;
      ctx.lineWidth = 1.5 * pr;
      ctx.setLineDash([5 * pr, 4 * pr]);
      ctx.beginPath();
      reference.points.forEach(([s, f], j) => (j === 0 ? ctx.moveTo(toX(s), toY(f)) : ctx.lineTo(toX(s), toY(f))));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // The working point's recent path, then the point.
    ctx.strokeStyle = C.point;
    ctx.lineWidth = 1.5 * pr;
    ctx.beginPath();
    trail.forEach((pt, j) => {
      const sx = toX(pt.x);
      const sy = toY(pt.y);
      if (j === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.globalAlpha = 0.5;
    ctx.stroke();
    ctx.globalAlpha = 1;
    const now = trail[trail.length - 1];
    if (now) {
      ctx.fillStyle = C.point;
      ctx.beginPath();
      ctx.arc(toX(now.x), toY(now.y), 5 * pr, 0, 2 * Math.PI);
      ctx.fill();
    }
    // Header: title and hint on the left, the legend on the right.
    ctx.fillStyle = C.text;
    ctx.font = font(pr, 12, "600");
    const title =
      axis === "alpha"
        ? combined
          ? "Lateral force against slip angle, braking or driving too"
          : "Lateral force against slip angle, at three loads"
        : "Longitudinal force against slip ratio, at three loads";
    ctx.fillText(title, panel.x + 10 * pr, panel.y + 18 * pr);
    ctx.font = font(pr, 10);
    ctx.fillStyle = C.dim;
    ctx.fillText(held === null ? "press on the plot to hold a slip" : "holding: drag to move, R to sweep", panel.x + 10 * pr, panel.y + 33 * pr);
    const legend: [string, string][] = curves.map((c, i) => [c.label, C.curves[i % C.curves.length]!]);
    if (reference) legend.push([reference.label, C.curves[3]!]);
    let lx = panel.x + panel.w - 10 * pr;
    ctx.textAlign = "right";
    for (let i = legend.length - 1; i >= 0; i--) {
      const [label, colour] = legend[i]!;
      ctx.fillStyle = colour;
      ctx.fillText(label, lx, panel.y + 33 * pr);
      lx -= ctx.measureText(label).width + 14 * pr;
    }
    ctx.textAlign = "left";
  }

  function drawCircle(ctx: OffscreenCanvasRenderingContext2D, L: Layout): void {
    const { x, y, size } = L.circle;
    const pr = L.pr;
    const cx = x + size / 2;
    const cy = y + size / 2;
    const r = size / 2 - 6 * pr;
    // Lateral force (y, to the left) is drawn to the left, so arrows agree
    // with the patch view; forward force is up.
    const toS = (fx: number, fy: number): [number, number] => [cx - (fy / fmax) * r, cy - (fx / fmax) * r];
    ctx.fillStyle = C.panel;
    ctx.fillRect(x, y, size, size);
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = pr;
    ctx.beginPath();
    ctx.moveTo(x, cy);
    ctx.lineTo(x + size, cy);
    ctx.moveTo(cx, y);
    ctx.lineTo(cx, y + size);
    ctx.stroke();
    ctx.strokeStyle = C.curves[1]!;
    ctx.lineWidth = 1.5 * pr;
    ctx.beginPath();
    envelope.forEach(([fx, fy], i) => {
      const [sx, sy] = toS(fx, fy);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.closePath();
    ctx.stroke();
    ctx.strokeStyle = C.point;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    trail.forEach((pt, j) => {
      const [sx, sy] = toS(pt.fx, pt.fy);
      if (j === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.stroke();
    ctx.globalAlpha = 1;
    const [px, py] = toS(last.fx, last.fy);
    arrow(ctx, cx, cy, px, py, C.force, 2 * pr);
    ctx.fillStyle = C.dim;
    ctx.font = font(pr, 10);
    ctx.fillText("friction circle", x + 6 * pr, y + 14 * pr);
    ctx.fillText("forward", cx + 4 * pr, y + 26 * pr);
    ctx.fillText("left", x + 6 * pr, cy - 4 * pr);
  }

  function drawPatch(ctx: OffscreenCanvasRenderingContext2D, L: Layout, inp: RigInput): void {
    const { x, y, w, h } = L.patch;
    const pr = L.pr;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.fillStyle = C.panel;
    ctx.fillRect(x, y, w, h);
    const half = last.halfLength ?? 0.07;
    // Scale: the patch is about 30% of the panel's height, and the tyre's
    // width at most 70% of the panel's.
    const scale = Math.min((h * 0.3) / (2 * half), (w * 0.7) / 0.205);
    const cx = x + w / 2;
    const cy = y + h * 0.5;
    // The tyre around the patch (0.205 m wide, 0.62 m long), heading up.
    const tw = 0.205 * scale;
    const tl = 2 * TYRE.radius * scale;
    ctx.fillStyle = C.tyre;
    ctx.beginPath();
    ctx.roundRect(cx - tw / 2, cy - tl / 2, tw, tl, 18 * pr);
    ctx.fill();
    // The patch, coloured by how much of it slides (when the model says).
    const pw = 0.17 * scale;
    const pl = 2 * half * scale;
    ctx.fillStyle = "#3b4352";
    ctx.fillRect(cx - pw / 2, cy - pl / 2, pw, pl);
    if (last.sliding !== undefined && !last.bristles) {
      ctx.fillStyle = C.slide;
      ctx.globalAlpha = 0.6;
      const sl = pl * last.sliding;
      ctx.fillRect(cx - pw / 2, cy + pl / 2 - sl, pw, sl);
      ctx.fillStyle = C.grip;
      ctx.fillRect(cx - pw / 2, cy - pl / 2, pw, pl - sl);
      ctx.globalAlpha = 1;
    }
    // Bristles in three rows across the tread (every row alike: the model
    // is one row), each from its root to its tip, the deflection drawn
    // larger than the patch.
    if (last.bristles) {
      ctx.lineWidth = 2 * pr;
      for (let row = -1; row <= 1; row++) {
        const bx = cx + row * pw * 0.3;
        for (const b of last.bristles) {
          const by = cy - b.x * scale;
          ctx.strokeStyle = b.sliding ? C.slide : C.grip;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx - b.dy * scale * MAGNIFY, by - b.dx * scale * MAGNIFY);
          ctx.stroke();
          ctx.fillStyle = ctx.strokeStyle;
          ctx.fillRect(bx - pr, by - pr, 2 * pr, 2 * pr);
        }
      }
    }
    // Heading (dashed), travel direction and force.
    ctx.setLineDash([6 * pr, 5 * pr]);
    ctx.strokeStyle = C.dim;
    ctx.lineWidth = pr;
    ctx.beginPath();
    ctx.moveTo(cx, y);
    ctx.lineTo(cx, y + h);
    ctx.stroke();
    ctx.setLineDash([]);
    const tl2 = h * 0.3;
    // The wheel moves along (cos α, −sin α) in its own frame (x forward, y left).
    arrow(ctx, cx, cy, cx + Math.sin(inp.alpha) * tl2, cy - Math.cos(inp.alpha) * tl2, C.travel, 2 * pr);
    // Force scale: the largest force reaches 40% of the panel's height, and
    // never past its sides.
    const fs = Math.min(h * 0.4, w * 0.45) / fmax;
    arrow(ctx, cx, cy, cx - last.fy * fs, cy - last.fx * fs, C.force, 3 * pr);
    // Where the lateral force acts (the pneumatic trail behind the centre).
    if (last.mz !== undefined && Math.abs(last.fy) > 1) {
      const trailM = last.mz / last.fy;
      ctx.fillStyle = C.force;
      ctx.beginPath();
      ctx.arc(cx, cy + trailM * scale, 4 * pr, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = C.text;
    ctx.font = font(pr, 12, "600");
    ctx.fillText("Contact patch, from above", x + 8 * pr, y + 18 * pr);
    ctx.font = font(pr, 10);
    ctx.fillStyle = C.travel;
    ctx.fillText("travel", x + 8 * pr, y + 33 * pr);
    ctx.fillStyle = C.force;
    ctx.fillText("force on the tyre", x + 50 * pr, y + 33 * pr);
    if (last.bristles) {
      ctx.fillStyle = C.grip;
      ctx.fillText("gripping", x + 8 * pr, y + 47 * pr);
      ctx.fillStyle = C.slide;
      ctx.fillText("sliding", x + 62 * pr, y + 47 * pr);
      ctx.fillStyle = C.dim;
      ctx.fillText(`(deflection ×${MAGNIFY})`, x + 108 * pr, y + 47 * pr);
    }
  }

  function drawReadout(ctx: OffscreenCanvasRenderingContext2D, L: Layout, inp: RigInput): void {
    const pr = L.pr;
    const mu = Math.max(1e-9, Math.hypot(last.fx, last.fy));
    const capacity = inp.surface.mu * inp.load;
    const rows: [string, string][] = [
      ["slip angle α", `${(inp.alpha / DEG).toFixed(1)}°`],
      ["slip ratio κ", `${(inp.kappa * 100).toFixed(1)}%`],
      ["load", `${(inp.load / 1000).toFixed(2)} kN`],
      ["lateral force", `${(last.fy / 1000).toFixed(2)} kN`],
      ["longitudinal force", `${(last.fx / 1000).toFixed(2)} kN`],
      ["force / (μ · load)", (mu / capacity).toFixed(2)],
    ];
    if (last.mz !== undefined) rows.push(["aligning torque", `${last.mz.toFixed(0)} N m`]);
    if (last.sliding !== undefined) rows.push(["patch sliding", `${Math.round(last.sliding * 100)}%`]);
    ctx.font = font(pr, 11);
    rows.forEach(([k, v], i) => {
      const yy = L.readout.y + 14 * pr + i * 17 * pr;
      ctx.fillStyle = C.dim;
      ctx.fillText(k, L.readout.x, yy);
      ctx.fillStyle = C.text;
      ctx.fillText(v, L.readout.x + 120 * pr, yy);
    });
  }

  function slipOnAxis(event: LabPointerEvent, lab: Lab): number | null {
    const { x, y, w, h } = plotArea(layout(lab));
    if (event.x < x || event.x > x + w || event.y < y || event.y > y + h) return null;
    const range = axisOf(lab.params) === "alpha" ? ALPHA_RANGE : KAPPA_RANGE;
    return -range + ((event.x - x) / w) * 2 * range;
  }

  return {
    setup(): void {
      model.reset?.();
    },
    draw(lab: Lab): void {
      const p = lab.params;
      prepare(p);
      const dt = Math.min(lab.delta, 0.1);
      // Advance: dynamic models in fixed small steps, steady ones once.
      const steps = model.step ? Math.max(1, Math.round(dt / STEP)) : 1;
      for (let i = 0; i < steps; i++) {
        time += model.step ? STEP : dt;
        const inp = input(p, time);
        last = model.step ? model.step(inp, STEP, p) : model.steady(inp, p);
        lastInput = inp;
      }
      const inp = lastInput ?? input(p, time);
      const axis = axisOf(p);
      trail.push({ t: time, x: axis === "alpha" ? inp.alpha : inp.kappa, y: axis === "alpha" ? last.fy : last.fx, fx: last.fx, fy: last.fy });
      trail = trail.filter((pt) => pt.t > time - TRAIL);

      const ctx = lab.ctx;
      const L = layout(lab);
      ctx.fillStyle = C.background;
      ctx.fillRect(0, 0, lab.width, lab.height);
      drawPatch(ctx, L, inp);
      drawPlot(ctx, L, p);
      drawCircle(ctx, L);
      drawReadout(ctx, L, inp);
    },
    pointer(event: LabPointerEvent, lab: Lab): void {
      if (event.kind === "down") {
        const s = slipOnAxis(event, lab);
        if (s !== null) {
          // A fresh trail, so no line joins the sweep to the held slip.
          if (held === null) trail = [];
          held = s;
          dragging = true;
        }
      } else if (event.kind === "move" && dragging) {
        const s = slipOnAxis(event, lab);
        if (s !== null) held = s;
      } else if (event.kind === "up" || event.kind === "leave") dragging = false;
    },
    key(event: LabKeyEvent): void {
      if (event.kind === "down" && event.code === "KeyR") {
        held = null;
        time = 0;
        trail = [];
        model.reset?.();
      }
    },
  };
}
