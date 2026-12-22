/// <reference path="../../../sdk/web/simlab.d.ts" />
// Magnet and Coil: move a magnet through a coil and a lamp lights; drop one
// down a copper pipe and it sinks as if through treacle. The same law both
// times: a changing flux drives a current, and the current pushes back
// (ring.ts).

import { C, clamp, css, heat, num, type Params, Ui } from "../shared/kit.ts";
import { METALS } from "../shared/units.ts";
import { Coil, type Magnet, massOf, pipeDrag } from "./ring.ts";

const G = 9.81;
/** Half the height of the picture (m), and the pipe's half-length. */
const HALF = 0.13;
const PIPE = 0.085;

let magnet: Magnet = { radius: 0.008, length: 0.03, strength: 1.2, density: 7500 };
let coil: Coil;
let drag = 0;
let built = "";
let z = 0.12;
let v = 0;
let time = 0;
let held = false;
let wantZ = 0;
let emf = 0;
let glow = 0;
let force = 0;
let trail: { t: number[]; flux: number[]; volts: number[]; amps: number[]; speed: number[] } = { t: [], flux: [], volts: [], amps: [], speed: [] };
let lap = 0;

function build(params: Params): void {
  built = JSON.stringify([params.scene, params.strength, params.turns, params.metal, params.wall, params.circuit]);
  magnet = { ...magnet, strength: num(params, "strength", 1.2) };
  const turns = Math.round(num(params, "turns", 600));
  // Half a millimetre of copper wire a turn, and a lamp of 10 ohms.
  coil = new Coil(magnet, 0.013, 0.036, turns, (turns * 2 * Math.PI * 0.013) / (5.96e7 * 1.3e-7) + 10);
  drag = pipeDrag(magnet, 0.0092, num(params, "wall", 2) / 1000, METALS[String(params.metal)]?.sigma ?? 0);
  z = 0.115;
  v = 0;
  time = 0;
  lap = 0;
  trail = { t: [], flux: [], volts: [], amps: [], speed: [] };
}

function step(params: Params, dt: number): void {
  const pipe = String(params.scene) === "Copper pipe";
  const n = 40;
  const h = dt / n;
  const open = params.circuit === false;
  for (let i = 0; i < n; i++) {
    if (pipe) {
      const m = massOf(magnet);
      const inside = Math.abs(z) < PIPE ? 1 : Math.max(0, 1 - (Math.abs(z) - PIPE) / 0.012);
      if (held) {
        v = clamp((wantZ - z) * 30, -3, 3);
        z += v * h;
      } else {
        // Terminal speed comes within a millisecond: the drag is taken exactly over each step.
        const c = (drag * inside) / m;
        const settle = c > 0 ? -G / c : 0;
        const keep = Math.exp(-c * h);
        const next = c > 0 ? settle + (v - settle) * keep : v - G * h;
        z += ((v + next) / 2) * h;
        v = next;
      }
      force = -drag * inside * v;
      if (z < -HALF - 0.02 && !held) {
        z = HALF + 0.02;
        v = 0;
        lap++;
      }
      continue;
    }
    // The coil: the magnet follows the pointer, or swings on a spring through it.
    const m = massOf(magnet);
    let push = 0;
    if (held) {
      const want = clamp((wantZ - z) * 25, -4, 4);
      v += (want - v) * Math.min(1, h * 200);
    } else {
      const f = num(params, "swings", 1.2);
      const w = 2 * Math.PI * f;
      // A hand that keeps it swinging 7 cm either way, whatever the coil does.
      time += h;
      const target = 0.07 * Math.cos(w * time);
      push = m * (w * w * 400 * (target - z) * 0.02 - 0.7 * w * 6 * (v + 0.07 * w * Math.sin(w * time)));
      v += (push / m) * h;
    }
    if (open) {
      coil.current = 0;
      emf = -coil.slope(z) * v;
      force = 0;
    } else {
      const r = coil.step(z, v, h);
      emf = r.emf;
      force = r.force;
      if (!held) v += (force / m) * h;
    }
    z = clamp(z + v * h, -HALF, HALF);
    glow += (coil.current ** 2 * 10 - glow) * Math.min(1, h * 14);
  }
}

export function setup(lab: Lab): void {
  build(lab.params as Params);
}

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  if (JSON.stringify([params.scene, params.strength, params.turns, params.metal, params.wall, params.circuit]) !== built) build(params);
  const pipe = String(params.scene) === "Copper pipe";
  const dt = Math.min(lab.delta, 0.034) / num(params, "slow", 1);
  if (dt > 0) step(params, dt);
  const now = (trail.t[trail.t.length - 1] ?? 0) + dt;
  if (dt > 0) {
    trail.t.push(now);
    trail.flux.push(coil.linked(z) * 1000);
    trail.volts.push(emf);
    trail.amps.push(coil.current * 1000);
    trail.speed.push(-v * 100);
    while (trail.t[0]! < now - 4) for (const k of ["t", "flux", "volts", "amps", "speed"] as const) trail[k].shift();
  }

  const ui = Ui.begin(lab);
  const { ctx, u } = ui;
  const left = ui.w * 0.46;
  const scale = (ui.h - 60) / (2 * HALF);
  const X = (x: number): number => (left / 2 + x * scale) * u;
  const Y = (y: number): number => (ui.h / 2 + 12 - y * scale) * u;
  const rect = (x0: number, y0: number, x1: number, y1: number, colour: string): void => {
    ctx.fillStyle = colour;
    ctx.fillRect(X(x0), Y(y1), X(x1) - X(x0), Y(y0) - Y(y1));
  };
  // Behind the magnet: the far side of the coil or pipe.
  const metal = METALS[String(params.metal)] ?? METALS.Copper!;
  const wall = num(params, "wall", 2) / 1000;
  const shade = (k: number): string => css(metal.colour.map((c) => c * 255 * k));
  const layers = 8;
  if (pipe) rect(-0.0092 - wall, -PIPE, 0.0092 + wall, PIPE, shade(0.35));
  else {
    ctx.strokeStyle = "#7a4a2c";
    ctx.lineWidth = 2.4 * u;
    for (let i = 0; i < layers; i++) {
      const y = ((i + 0.5) / layers - 0.5) * coil.length;
      ctx.beginPath();
      ctx.ellipse(X(0), Y(y), coil.radius * scale * u, 5 * u, 0, Math.PI, 2 * Math.PI);
      ctx.stroke();
    }
  }
  // The magnet, north up.
  rect(-magnet.radius, z, magnet.radius, z + magnet.length / 2, "#dc4a45");
  rect(-magnet.radius, z - magnet.length / 2, magnet.radius, z, "#3f6fdc");
  ui.text("N", X(0) / u, Y(z + magnet.length * 0.22) / u + 5, { size: 13, bold: true, align: "center" });
  ui.text("S", X(0) / u, Y(z - magnet.length * 0.28) / u + 5, { size: 13, bold: true, align: "center" });
  if (pipe) {
    // The near wall, cut away; the rings round the magnet glow with the current they carry.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 80; i++) {
        const y = (i / 80 - 0.5) * 2 * PIPE;
        const k = -coil.table.slope(z - y) * v;
        const strong = clamp(Math.abs(k) * 900, 0, 1);
        const base = metal.colour.map((c) => c * 200);
        const hot = k > 0 ? [255, 120, 80] : [90, 160, 255];
        ctx.fillStyle = css(base.map((c, j) => c + (hot[j]! - c) * strong));
        const x = side > 0 ? 0.0092 : -0.0092 - wall;
        ctx.fillRect(X(x), Y(y + (2 * PIPE) / 80), wall * scale * u, ((2 * PIPE) / 80) * scale * u + 1);
      }
    }
  } else {
    const strong = clamp(Math.abs(coil.current) * 25, 0, 1);
    const hot = coil.current > 0 ? [255, 130, 90] : [100, 165, 255];
    ctx.strokeStyle = css([205, 130, 80].map((c, j) => c + (hot[j]! - c) * strong));
    ctx.lineWidth = 3 * u;
    for (let i = 0; i < layers; i++) {
      const y = ((i + 0.5) / layers - 0.5) * coil.length;
      ctx.beginPath();
      ctx.ellipse(X(0), Y(y), coil.radius * scale * u, 5 * u, 0, 0, Math.PI);
      ctx.stroke();
    }
    // The lamp, on wires from the coil.
    const lx = X(coil.radius + 0.045);
    const ly = Y(0);
    ctx.strokeStyle = "#8a92a4";
    ctx.lineWidth = 1.5 * u;
    ctx.beginPath();
    for (const y of [coil.length / 2, -coil.length / 2]) {
      ctx.moveTo(X(coil.radius), Y(y * 0.9));
      if (params.circuit === false && y < 0) {
        ctx.lineTo(X(coil.radius + 0.018), Y(y * 0.9));
        ctx.lineTo(X(coil.radius + 0.028), Y(y * 0.9 + 0.012));
        continue;
      }
      ctx.lineTo(lx, Y(y * 0.9));
      ctx.lineTo(lx, ly + (y > 0 ? -12 : 12) * u);
    }
    ctx.stroke();
    const bright = clamp(Math.sqrt(glow) * 1.6, 0, 1);
    if (bright > 0.02) {
      const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, (24 + 60 * bright) * u);
      g.addColorStop(0, `rgba(255, 214, 130, ${0.75 * bright})`);
      g.addColorStop(1, "rgba(255, 200, 110, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lx, ly, (24 + 60 * bright) * u, 0, 7);
      ctx.fill();
    }
    ctx.fillStyle = css(heat(0.12 + 0.88 * bright));
    ctx.strokeStyle = "#c9cfdb";
    ctx.beginPath();
    ctx.arc(lx, ly, 12 * u, 0, 7);
    ctx.fill();
    ctx.stroke();
  }
  // The push on the magnet.
  const f = clamp(force * (pipe ? 160 : 60), -46, 46);
  if (Math.abs(f) > 1.5) {
    const x = X(-0.028);
    const y = Y(z);
    ctx.strokeStyle = ctx.fillStyle = C.warning;
    ctx.lineWidth = 3 * u;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - f * u);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y - (f + 6 * Math.sign(f)) * u);
    ctx.lineTo(x - 5 * u, y - f * u);
    ctx.lineTo(x + 5 * u, y - f * u);
    ctx.fill();
    ui.text("push back", x / u - 8, y / u + 3, { size: 10, colour: C.dim, align: "right" });
  }

  ui.text(pipe ? `Magnet in a ${metal === METALS.Plastic ? "plastic" : String(params.metal).toLowerCase()} pipe` : "Magnet and Coil", 12, 20, { size: 13, bold: true });
  const x0 = left + 6;
  const w = ui.w - x0 - 10;
  const each = (ui.h - 34) / (pipe ? 2 : 3) - 6;
  const span = (a: number[], least: number): { min: number; max: number } => {
    const m = Math.max(least, ...a.map(Math.abs)) * 1.15;
    return { min: -m, max: m };
  };
  const axis = { min: Math.max(0, now - 4), max: Math.max(4, now) };
  if (pipe) {
    const terminal = drag > 0 ? (massOf(magnet) * G) / drag : Infinity;
    ui.text(`${(-v * 100).toFixed(1)} cm/s; ${Number.isFinite(terminal) ? `it settles at ${(terminal * 100).toFixed(1)} cm/s where its weight equals the push` : "nothing to slow it"}${lap ? ` · dropped ${lap + 1} times` : ""}`, 12, 35, { size: 11, colour: C.dim });
    ui.chart(x0, 44, w, each - 12, { title: "Speed of falling (cm/s)", series: [{ name: "", colour: C.blue, x: trail.t, y: trail.speed }], x: axis, y: { min: 0, max: Math.max(5, ...trail.speed) * 1.15 }, unit: "s", limits: Number.isFinite(terminal) && terminal < 3 ? [{ y: terminal * 100, name: `${(terminal * 100).toFixed(1)} cm/s` }] : [] });
    // How the settled speed depends on the wall and the metal.
    const list = ["Copper", "Aluminium", "Brass", "Steel"].map((name) => ({ name, c: pipeDrag_(name, wall) }));
    const y0 = 44 + each;
    ui.box(x0, y0, w, each - 12);
    ui.text("Where it settles, by the pipe's metal", x0 + 9, y0 + 15, { size: 11, bold: true });
    const speeds = list.map((l) => (massOf(magnet) * G) / l.c);
    const most = Math.min(3, Math.max(...speeds));
    list.forEach((l, i) => ui.bar(x0 + 10, y0 + 32 + i * 22, w - 20, l.name.toLowerCase(), `${(speeds[i]! * 100).toFixed(1)} cm/s`, speeds[i]! / most, l.name === String(params.metal) ? C.blue : "#5a6274"));
  } else {
    ui.text(`${Math.round(coil.turns)} turns · lamp ${(glow * 1000).toFixed(0)} mW${params.circuit === false ? " · circuit open: a voltage but no current, and no push" : ""}`, 12, 35, { size: 11, colour: C.dim });
    ui.chart(x0, 44, w, each - 10, { title: "Flux through the coil (mWb, all turns)", series: [{ name: "", colour: C.violet, x: trail.t, y: trail.flux }], x: axis, y: { min: 0, max: Math.max(1, ...trail.flux) * 1.15 }, unit: "s" });
    ui.chart(x0, 40 + each, w, each - 6, { title: "Voltage: how fast the flux changes (V)", series: [{ name: "", colour: C.orange, x: trail.t, y: trail.volts }], x: axis, y: span(trail.volts, 0.2), unit: "s" });
    ui.chart(x0, 40 + 2 * each, w, each - 6, { title: "Current (mA)", series: [{ name: "", colour: C.blue, x: trail.t, y: trail.amps }], x: axis, y: span(trail.amps, 5), unit: "s" });
  }
  ui.hint("drag the magnet up and down");
}

const drags = new Map<string, number>();
function pipeDrag_(name: string, wall: number): number {
  const key = `${name}:${wall}:${magnet.strength}`;
  if (!drags.has(key)) drags.set(key, pipeDrag(magnet, 0.0092, wall, METALS[name]!.sigma));
  return drags.get(key)!;
}

export function pointer(event: LabPointerEvent, lab: Lab): void {
  const scale = (lab.height / lab.pixelRatio - 60) / (2 * HALF);
  const y = (lab.height / lab.pixelRatio / 2 + 12 - event.y / lab.pixelRatio) / scale;
  if (event.kind === "down" && event.x < lab.width * 0.46) held = true;
  if (event.kind === "up" || event.kind === "leave") {
    held = false;
    // Let go: the swing carries on from where it is.
    time = 0;
  }
  if (held) wantZ = clamp(y, -HALF, HALF);
}
