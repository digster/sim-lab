/// <reference path="../../../sdk/web/simlab.d.ts" />
// Integrators: the same orbit by six ways of stepping, each allowed the same
// number of looks at the pull, and how far each has gone wrong so far.

import { C, num, type Params, SERIES, Ui } from "../shared/kit.ts";
import { burrau, eight, ellipse, energy, gravity, METHODS, type Moving, type Problem, type Pull, truth } from "./methods.ts";

const SHORT = ["Euler", "Euler, swapped", "Leapfrog", "Runge-Kutta 4", "Yoshida 4", "Leapfrog, varied"];
const COLOURS = [SERIES[1]!, SERIES[3]!, SERIES[0]!, SERIES[4]!, SERIES[2]!, SERIES[6]!];
interface Run {
  m: Moving;
  /** Places lately, for the trail: x and y of each body, one after the other. */
  trail: number[];
  /** The worst the energy was off since the last point of the curve, and the curves. */
  worst: number;
  gone: boolean;
  energy: number[];
  off: number[];
}
let problem: Problem;
let pull: Pull;
let e0 = 0;
let runs: Run[] = [];
let when: number[] = [];
let made = "";
let clock = 0;
const zoom = { k: 1 };

function begin(params: Params): void {
  const name = String(params.problem);
  problem = name === "A figure of eight" ? eight() : name === "Three from rest" ? burrau() : ellipse(num(params, "e", 0.5));
  pull = gravity(problem.mass);
  runs = METHODS.map(() => ({ m: { x: Float64Array.from(problem.x), v: Float64Array.from(problem.v), t: 0, calls: 0 }, trail: [], worst: 0, gone: false, energy: [], off: [] }));
  e0 = energy(problem.mass, runs[0]!.m);
  when = [];
  clock = 0;
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const asks = Math.round(num(params, "asks", 200));
  const key = JSON.stringify([params.problem, params.e, asks]);
  if (key !== made) {
    made = key;
    begin(params);
  }
  const single = String(params.problem) === "An ellipse";
  const e = num(params, "e", 0.5);
  if (lab.delta > 0) {
    // Faster and faster, if wanted, since errors grow by the hundredfold.
    const pace = num(params, "speed", 0.5) * (params.hurry === false ? 1 : Math.min(60, 1 + clock / problem.round / 6));
    const to = clock + Math.min(lab.delta, 0.05) * pace * problem.round;
    const until = performance.now() + 14;
    runs.forEach((r, i) => {
      const method = METHODS[i]!;
      const h = (problem.round * method.asks) / asks;
      let n = 0;
      while (r.m.t < to && !r.gone) {
        method.step(r.m, pull, h);
        const d = Math.abs(energy(problem.mass, r.m) / e0 - 1);
        r.worst = Math.max(r.worst, Number.isFinite(d) ? d : 1e9);
        if (++n % 2 === 0 || pace < 3) for (const v of r.m.x) r.trail.push(v);
        if (!Number.isFinite(r.m.x[0]!) || Math.abs(r.m.x[r.m.x.length - 1]!) > 1e4) r.gone = true;
        if (n % 64 === 0 && performance.now() > until) break;
      }
      const keep = 2 * problem.mass.length * 900;
      if (r.trail.length > keep) r.trail.splice(0, r.trail.length - keep);
    });
    // The clock is where the slowest has got to.
    clock = Math.min(to, ...runs.filter((r) => !r.gone).map((r) => r.m.t));
    // Points of the curves: evenly spaced on a scale of powers of ten.
    const rounds = clock / problem.round;
    const last = when[when.length - 1] ?? 0;
    // Each stands for once round at least: within that, errors rise and fall.
    if (rounds > (params.problem === "Three from rest" ? last * 1.06 + 0.02 : Math.max(last * 1.06, last + 1))) {
      when.push(rounds);
      runs.forEach((r) => {
        r.energy.push(Math.max(r.worst, 1e-15));
        r.worst = 0;
        if (single) {
          const q = truth(e, r.m.t);
          r.off.push(Math.max(1e-7, Math.min(10, Math.hypot(r.m.x[2]! - r.m.x[0]! - q[0], r.m.x[3]! - r.m.x[1]! - q[1]))));
        }
      });
    }
  }
  const ui = Ui.begin(lab);
  const { ctx, u } = ui;
  const wide = Math.max(230, ui.w * 0.42);
  const left = ui.w - wide - 20;
  const [pw, ph] = [left / 3, (ui.h - 78) / 2];
  const reach = (single ? 1.75 : String(params.problem) === "Three from rest" ? 6.5 : 1.5) / zoom.k;
  ui.panel(10, 10, left - 8, "Integrators", `${(clock / problem.round).toFixed(clock / problem.round < 100 ? 1 : 0)} times round, ${asks} looks at the pull each time`);
  runs.forEach((r, i) => {
    const x = 10 + (i % 3) * pw;
    const y = 54 + Math.floor(i / 3) * (ph + 4);
    ui.box(x, y, pw - 8, ph);
    ui.text(SHORT[i]!, x + 8, y + 15, { size: 10.5, bold: true, colour: COLOURS[i]! });
    const err = r.energy[r.energy.length - 1];
    ui.text(r.gone ? "flown away" : err === undefined ? "" : `energy off ${err < 0.001 ? err.toExponential(0) : `${(100 * err).toFixed(1)}%`}`, x + 8, y + ph - 8, { size: 9.5, colour: C.dim });
    ctx.save();
    ctx.beginPath();
    ctx.rect(x * u, (y + 20) * u, (pw - 8) * u, (ph - 38) * u);
    ctx.clip();
    const s = Math.min(pw - 8, ph - 38) / 2 / reach;
    const [cx, cy] = [x + (pw - 8) / 2 - (single ? 0.35 * s * num(params, "e", 0.5) * 2 : 0), y + ph / 2 + 1];
    const X = (v: number): number => (cx + v * s) * u;
    const Y = (v: number): number => (cy - v * s) * u;
    if (single) {
      // The true ellipse, faint.
      ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
      ctx.lineWidth = u;
      ctx.beginPath();
      ctx.ellipse(X(e), Y(0), s * u, s * u * Math.sqrt(1 - e * e), 0, 0, 7);
      ctx.stroke();
    }
    const n = problem.mass.length;
    const points = r.trail.length / (2 * n);
    for (let b = single ? 1 : 0; b < n; b++) {
      ctx.strokeStyle = single ? COLOURS[i]! : SERIES[b]!;
      ctx.lineWidth = 1.2 * u;
      // Older parts fainter, in eight pieces.
      for (let k = 0; k < 8; k++) {
        ctx.globalAlpha = 0.12 + 0.11 * k;
        ctx.beginPath();
        for (let q = Math.floor((k * points) / 8); q <= Math.min(points - 1, Math.floor(((k + 1) * points) / 8)); q++) {
          const [px, py] = [X(r.trail[2 * (q * n + b)]!), Y(r.trail[2 * (q * n + b) + 1]!)];
          if (q === Math.floor((k * points) / 8)) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(X(r.m.x[2 * b]!), Y(r.m.x[2 * b + 1]!), (single ? 2.5 : 2 + 0.4 * Math.sqrt(problem.mass[b]!)) * u, 0, 7);
      ctx.fill();
    }
    if (single) {
      ctx.fillStyle = C.yellow;
      ctx.beginPath();
      ctx.arc(X(0), Y(0), 4 * u, 0, 7);
      ctx.fill();
      const q = truth(e, r.m.t);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.7)";
      ctx.lineWidth = u;
      ctx.beginPath();
      ctx.arc(X(q[0]), Y(q[1]), 4.5 * u, 0, 7);
      ctx.stroke();
    }
    ctx.restore();
  });
  const from = params.problem === "Three from rest" ? 0.1 : 1;
  const to = Math.max(from * 10, when[when.length - 1] ?? 1);
  const x = when.map((w) => Math.log10(Math.max(w, from)));
  const power = (v: number): string => (Math.abs(v - Math.round(v)) > 0.01 ? "" : v === 0 ? "1" : v > 0 && v < 4 ? String(10 ** v) : `1e${v.toFixed(0)}`);
  const high = single ? (ui.h - 54) / 2 : ui.h - 44;
  ui.chart(left + 10, 10, wide, high, { title: "Energy off by (share), by times round", series: runs.map((r, i) => ({ name: "", colour: COLOURS[i]!, x, y: r.energy.map((v) => Math.max(-10, Math.min(2, Math.log10(v)))), width: 2 })), x: { min: Math.log10(from), max: Math.log10(to), format: power }, y: { min: -8, max: 2, format: power } });
  if (single) ui.chart(left + 10, 20 + high, wide, high, { title: "How far from where it should be", series: runs.map((r, i) => ({ name: "", colour: COLOURS[i]!, x, y: r.off.map((v) => Math.log10(v)), width: 2 })), x: { min: Math.log10(from), max: Math.log10(to), format: power }, y: { min: -5, max: 1, format: power } });
  ui.hint(single ? "white ring: where the planet should be · scroll: nearer or further" : "scroll: nearer or further");
}
export function pointer(event: LabPointerEvent): void {
  if (event.kind === "wheel") zoom.k = Math.min(8, Math.max(0.1, zoom.k * Math.exp(-(event.delta ?? 0) * 0.0012)));
}
