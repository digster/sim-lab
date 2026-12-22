/// <reference path="../../../sdk/web/simlab.d.ts" />
// Planets: the sun's eight as they stood in 2000, and three things to do with
// them: let them run for a thousand years, sprinkle asteroids between Mars and
// Jupiter, or send a star through.

import { C, num, type Params, random, SERIES, Ui } from "../shared/kit.ts";
import { GM, onEllipse, PLANETS, solar, type System } from "./system.ts";

/** Where an asteroid goes round a whole number of times while Jupiter does. */
const RESONANCES: [string, number][] = [["4:1", 4], ["3:1", 3], ["5:2", 2.5], ["7:3", 7 / 3], ["2:1", 2]];
const BINS = 48;
const [INNER, OUTER] = [2, 3.55];
let system: System;
let e0 = 0;
let first = 0; // the first planet included
let made = "";
let began: number[] = [];
let lost = 0;
let owed = 0;
let when: number[] = [];
let off: number[] = [];
let worst = 0;
let round: number[][] = [];
const camera = { yaw: 0.5, pitch: 0.95, zoom: 1 };
let dragging: { x: number; y: number } | null = null;

function begin(params: Params): void {
  const scene = String(params.scene);
  const belt = scene === "The asteroid belt";
  first = belt ? 4 : 0;
  const n = belt ? Math.round(num(params, "asteroids", 700)) : 0;
  system = solar(n, num(params, "jupiter", 1), first);
  const rand = random(4);
  for (let i = 0; i < n; i++) onEllipse(2.05 + 1.45 * rand(), 0.12 * rand(), 0.1 * rand(), 6.2832 * rand(), 6.2832 * rand(), 6.2832 * rand(), GM, system.x, system.v, 3 * system.count++);
  system.settle();
  if (scene === "A star goes by") {
    const [near, speed] = [num(params, "near", 30), 1.4];
    // From below, past the sun, and away: a straight line, for it has the whole galaxy's pull behind it.
    system.star = { mass: num(params, "star", 0.6), at: (t) => [near * 0.8, near * 0.6, speed * (t - 90)] };
  }
  e0 = system.energy();
  began = histogram();
  lost = owed = worst = 0;
  when = [];
  off = [];
  round = PLANETS.slice(first).map(() => []);
}
function histogram(): number[] {
  const h = new Array<number>(BINS).fill(0);
  for (let i = system.heavy; i < system.count; i++) {
    const b = Math.floor(((system.shape(i).a - INNER) / (OUTER - INNER)) * BINS);
    if (b >= 0 && b < BINS) h[b]!++;
  }
  return h;
}
let bars: number[] = [];
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const scene = String(params.scene);
  const belt = scene === "The asteroid belt";
  const key = JSON.stringify([scene, params.jupiter, params.asteroids, params.near, params.star, params.method, params.step]);
  if (key !== made) {
    made = key;
    begin(params);
    bars = began;
  }
  const h = (belt ? 180 : num(params, "step", 8)) / 365.25;
  if (lab.delta > 0) {
    // As fast as asked for, if there is time for it.
    owed += Math.min(lab.delta, 0.05) * num(params, "speed", 1) * (belt ? 2000 : scene === "A star goes by" ? 12 : 1.5) * (belt || scene === "A star goes by" ? 1 : Math.min(40, 1 + system.t / 12));
    const until = performance.now() + 13;
    const leap = params.method === "Leapfrog";
    let n = 0;
    while (owed >= h) {
      owed -= h;
      if (leap) system.leap(h);
      else system.step(h);
      if (++n % 8 === 0) {
        worst = Math.max(worst, Math.abs(system.energy() / e0 - 1));
        if (performance.now() > until) owed = 0;
      }
    }
    if (n > 0 && !belt) worst = Math.max(worst, Math.abs(system.energy() / e0 - 1));
    if (belt && lab.frame % 10 === 0) {
      // Those that come near Mars or Jupiter do not stay long. They are taken away at once.
      for (let i = system.count - 1; i >= system.heavy; i--) {
        const s = system.shape(i);
        if (s.a > 0 && s.a * (1 - s.e) > 1.5 && s.a * (1 + s.e) < 4.7) continue;
        system.remove(i);
        lost++;
      }
      bars = histogram();
    }
    const last = when[when.length - 1] ?? 0;
    if (system.t > last + Math.max(0.2, last * 0.03)) {
      when.push(system.t);
      off.push(Math.max(worst, 1e-14));
      worst = 0;
      round.forEach((r, i) => r.push(Math.min(1, system.shape(i).a > 0 ? system.shape(i).e : 1)));
      if (when.length > 600) {
        // Every other point is enough for the older half.
        const keep = (_: number, i: number): boolean => i > 300 || i % 2 === 0;
        when = when.filter(keep);
        off = off.filter(keep);
        round = round.map((r) => r.filter(keep));
      }
    }
  }
  const ui = Ui.begin(lab);
  const { ctx, u } = ui;
  const side = Math.max(210, ui.w * 0.36);
  const [cx, cy] = [(ui.w - side) / 2 + 4, ui.h / 2 + 8];
  const squeeze = params.squeeze !== false && !belt;
  const reach = belt ? 6 : squeeze ? Math.sqrt(32) : 32;
  const scale = (Math.min(ui.w - side - 20, ui.h - 40) / 2 / reach) * camera.zoom;
  const [cyaw, syaw, cp, sp] = [Math.cos(camera.yaw), Math.sin(camera.yaw), Math.cos(camera.pitch), Math.sin(camera.pitch)];
  const at = (x: number, y: number, z: number): [number, number] => {
    const k = squeeze ? (x * x + y * y + z * z + 1e-9) ** -0.25 : 1;
    const [a, b] = [(x * cyaw - y * syaw) * k, (x * syaw + y * cyaw) * k];
    return [(cx + a * scale) * u, (cy - (b * sp + z * k * cp) * scale) * u];
  };
  // Everyone's ellipse as it is now.
  for (let i = 0; i < system.heavy; i++) {
    const s = system.shape(i);
    if (!(s.a > 0) || s.a > 400) continue;
    ctx.strokeStyle = PLANETS[first + i]!.colour;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = u;
    ctx.beginPath();
    const axes = frame(i);
    for (let q = 0; q <= 120; q++) {
      const E = (q / 120) * 2 * Math.PI;
      const [a, b] = [s.a * (Math.cos(E) - s.e), s.a * Math.sqrt(1 - s.e * s.e) * Math.sin(E)];
      const [X, Y] = at(a * axes[0]! + b * axes[3]!, a * axes[1]! + b * axes[4]!, a * axes[2]! + b * axes[5]!);
      if (q === 0) ctx.moveTo(X, Y);
      else ctx.lineTo(X, Y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = "rgba(210, 200, 180, 0.75)";
  for (let i = system.heavy; i < system.count; i++) {
    const [X, Y] = at(system.x[3 * i]!, system.x[3 * i + 1]!, system.x[3 * i + 2]!);
    ctx.fillRect(X - 0.6 * u, Y - 0.6 * u, 1.2 * u, 1.2 * u);
  }
  const ball = (X: number, Y: number, r: number, colour: string): void => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(X, Y, r * u, 0, 7);
    ctx.fill();
  };
  ball(...at(0, 0, 0), 5, "#ffd76a");
  for (let i = 0; i < system.heavy; i++) {
    const q = PLANETS[first + i]!;
    const [X, Y] = at(system.x[3 * i]!, system.x[3 * i + 1]!, system.x[3 * i + 2]!);
    ball(X, Y, q.size * (q.name === "Jupiter" ? num(params, "jupiter", 1) ** 0.2 : 1), q.colour);
    ui.text(q.name, X / u + 7, Y / u - 5, { size: 9.5, colour: C.dim });
  }
  if (system.star) {
    const [X, Y] = at(...system.star.at(system.t));
    ball(X, Y, 6, "#ff9a5c");
    if (X > 0 && X < (ui.w - side) * u && Y > 0 && Y < lab.height) ui.text("another star", X / u + 9, Y / u - 6, { size: 9.5, colour: "#ffb98c" });
  }
  // The right column.
  const x = ui.w - side - 2;
  const years = system.t;
  const under = ui.panel(x, 10, side - 8, "Planetary System", belt ? `${Math.round(years).toLocaleString("en-GB")} years, half a year a step` : `${years < 100 ? years.toFixed(1) : Math.round(years).toLocaleString("en-GB")} years, ${num(params, "step", 8)} days a step`, [
    ...(belt ? ([["asteroids", `${system.count - system.heavy} of ${began.reduce((a, b) => a + b, 0)}`], ["lost to Mars and Jupiter", `${lost}`]] as [string, string][]) : []),
    ["energy off by", off.length ? off[off.length - 1]!.toExponential(1) : "–"],
  ]);
  const room = ui.h - under - 40;
  if (belt) {
    ui.box(x, under + 8, side - 8, room);
    ui.text("Asteroids by distance from the sun", x + 9, under + 24, { size: 11, bold: true });
    const [bx, by, bw, bh] = [x + 12, under + 54, side - 32, room - 78];
    const top = Math.max(4, ...began, ...bars);
    for (let b = 0; b < BINS; b++) {
      const w = bw / BINS;
      ui.box(bx + b * w, by + bh * (1 - began[b]! / top), w - 1, (bh * began[b]!) / top, "rgba(255, 255, 255, 0.10)", 1);
      ui.box(bx + b * w, by + bh * (1 - bars[b]! / top), w - 1, (bh * bars[b]!) / top, SERIES[0]!, 1);
    }
    const jupiter = system.shape(0).a;
    for (const [name, k] of RESONANCES) {
      const a = jupiter * k ** (-2 / 3);
      const X = bx + ((a - INNER) / (OUTER - INNER)) * bw;
      ctx.strokeStyle = C.orange;
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = u;
      ctx.beginPath();
      ctx.moveTo(X * u, (by - 6) * u);
      ctx.lineTo(X * u, (by + bh) * u);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ui.text(name, X, by - 10, { size: 9.5, colour: C.orange, align: "center" });
    }
    for (const a of [2, 2.5, 3, 3.5]) ui.text(String(a), bx + ((a - INNER) / (OUTER - INNER)) * bw, by + bh + 13, { size: 9.5, colour: C.dim, align: "center" });
  } else {
    const to = Math.max(1, years);
    const half = system.star ? room : (room - 8) / 2;
    ui.chart(x, under + 8, side - 8, half, { title: "How far from a circle (0 to 1)", series: round.map((y, i) => ({ name: "", colour: PLANETS[first + i]!.colour, x: when, y, width: 1.6 })), x: { min: 0, max: to }, y: { min: 0, max: system.star ? 1 : 0.25 } });
    if (!system.star) ui.chart(x, under + 16 + half, side - 8, half, { title: "Energy off by (powers of ten)", series: [{ name: "", colour: C.aqua, x: when, y: off.map((e) => Math.log10(e)), width: 2 }], x: { min: 0, max: to }, y: { min: -10, max: -2 } });
  }
  ui.hint("drag to look round · scroll to go nearer");
}
/** The two directions of someone's ellipse: towards its nearest point, and square to that. */
function frame(i: number): number[] {
  const { x, v } = system;
  const k = 3 * i;
  const s = [0, 0, 0];
  for (let j = 0; j < system.heavy; j++) for (let c = 0; c < 3; c++) s[c]! += system.mass[j]! * v[3 * j + c]!;
  const [px, py, pz, vx, vy, vz] = [x[k]!, x[k + 1]!, x[k + 2]!, v[k]! + s[0]!, v[k + 1]! + s[1]!, v[k + 2]! + s[2]!];
  const h = [py * vz - pz * vy, pz * vx - px * vz, px * vy - py * vx];
  const r = Math.hypot(px, py, pz);
  const mu = GM * (1 + system.mass[i]!);
  const e = [(vy * h[2]! - vz * h[1]!) / mu - px / r, (vz * h[0]! - vx * h[2]!) / mu - py / r, (vx * h[1]! - vy * h[0]!) / mu - pz / r];
  const l = Math.hypot(...e) || 1;
  const m = Math.hypot(...h) || 1;
  const p = e.map((q) => q / l);
  return [...p, (h[1]! * p[2]! - h[2]! * p[1]!) / m, (h[2]! * p[0]! - h[0]! * p[2]!) / m, (h[0]! * p[1]! - h[1]! * p[0]!) / m];
}
export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (event.kind === "wheel") camera.zoom = Math.min(40, Math.max(0.15, camera.zoom * Math.exp(-(event.delta ?? 0) * 0.0012)));
  else if (event.kind === "down") dragging = { x: event.x, y: event.y };
  else if (event.kind === "up" || event.kind === "leave") dragging = null;
  else if (dragging) {
    camera.yaw += ((event.x - dragging.x) / lab.pixelRatio) * 0.008;
    camera.pitch = Math.min(1.57, Math.max(0, camera.pitch + ((event.y - dragging.y) / lab.pixelRatio) * 0.008));
    dragging = { x: event.x, y: event.y };
  }
}
