/// <reference path="../../../sdk/web/simlab.d.ts" />
// Magnetic Levitation: a ball hung under an electromagnet, or a train hung
// under its rail, by nothing but quick thinking (float.ts). The map shows
// which gains can hold it; click there to choose them, click the ball to
// push it.

import { C, clamp, css, diverging, num, type Params, random, Ui } from "../shared/kit.ts";
import { G, hover, least, Levitator, type Rig } from "./float.ts";

const STEP = 2.5e-5;
const BALL: Omit<Rig, "lag" | "sample" | "noise"> = { mass: 0.05, gap: 0.012, constant: 6e-5, most: 30 };
let rig: Rig;
let levitator: Levitator;
let built = "";
let gains = { p: 0, d: 0, i: 0 };
let chosen: { p: number; d: number } | null = null;
let push = 0;
let clock = 0;
let gone = 0;
let trail = { t: [] as number[], gap: [] as number[], amps: [] as number[] };
/** Where the map is (CSS pixels), and its ends in P and D. */
let map = { x: 0, y: 0, w: 1, h: 1, p: 1, d: 1 };

function build(p: Params): void {
  built = JSON.stringify([p.lag, p.rate, p.noise, p.scene, p.p, p.d]);
  rig = { ...BALL, lag: num(p, "lag", 2) / 1000, sample: 1 / num(p, "rate", 4000), noise: num(p, "noise", 0.02) / 1000 };
  levitator = new Levitator(rig, random(3));
  chosen = null;
  trail = { t: [], gap: [], amps: [] };
  gone = 0;
}
export function setup(lab: Lab): void {
  build(lab.params as Params);
}
/** The rail's unevenness as the train runs along: a few waves, a couple of millimetres. */
const rail = (s: number): number => 0.0011 * Math.sin(s * 1.7) + 0.0007 * Math.sin(s * 4.3 + 1) + 0.0004 * Math.sin(s * 9.1);

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  if (JSON.stringify([params.lag, params.rate, params.noise, params.scene, params.p, params.d]) !== built) build(params);
  const unit = least(rig, 0).p;
  // The sliders are in multiples of what is needed; a click on the map overrules them.
  gains = { p: unit * (chosen?.p ?? num(params, "p", 2)), d: 0, i: num(params, "i", 3) * unit };
  gains.d = rig.lag * unit * (chosen?.d ?? num(params, "d", 8));
  const on = params.on !== false;
  const train = String(params.scene) === "Train";
  const slow = num(params, "slow", 1);
  const dt = Math.min(lab.delta, 0.034) / slow;
  const speed = 25;
  for (let t = 0; t < dt; t += STEP) {
    clock += STEP;
    levitator.step(gains, on, push * rig.mass * G, train ? rail(clock * speed * 0.35) : 0, STEP);
  }
  push *= Math.exp(-dt / 0.03);
  if (levitator.state !== "up") gone += dt * slow;
  else gone = 0;
  if (gone > 1.6) {
    const keep = chosen;
    build(params);
    chosen = keep;
  }
  if (dt > 0) {
    trail.t.push(levitator.time);
    trail.gap.push(levitator.gap * 1000);
    trail.amps.push(levitator.current);
    while (trail.t[0]! < levitator.time - 3 / slow) for (const k of ["t", "gap", "amps"] as const) trail[k].shift();
  }

  const ui = Ui.begin(lab);
  const { ctx, u } = ui;
  const left = ui.w * 0.44;
  const cx = (left / 2) * u;
  const mm = Math.min(5.2, (ui.h - 180) / 52) * u;
  const top = 112 * u;
  const amps = levitator.current;
  const hot = css(diverging(clamp(amps / (2 * hover(rig)), 0, 1)));
  if (train) {
    // A rail held up by posts; the train's arm reaches round under it and pulls itself up.
    const y = top - levitator.track * 1000 * mm;
    ctx.fillStyle = "#3a4150";
    ctx.fillRect(cx - 40 * u, top - 34 * u, 80 * u, 24 * u);
    ctx.fillStyle = "#8a92a4";
    ctx.beginPath();
    ctx.moveTo(0, top - 10 * u);
    for (let x = 0; x <= left * u; x += 4 * u) ctx.lineTo(x, top - rail(clock * speed * 0.35 + ((x - cx) / u) * 0.02) * 1000 * mm);
    ctx.lineTo(left * u, top - 10 * u);
    ctx.fill();
    const g = y + levitator.gap * 1000 * mm;
    ctx.fillStyle = "#d9dde6";
    ctx.beginPath();
    ctx.roundRect(cx - 95 * u, g + 26 * u, 190 * u, 74 * u, 16 * u);
    ctx.fill();
    ctx.fillStyle = "#22303f";
    for (let i = 0; i < 5; i++) ctx.fillRect(cx + (-78 + i * 32) * u, g + 40 * u, 24 * u, 18 * u);
    ctx.fillStyle = "#555d6e";
    ctx.fillRect(cx - 26 * u, g, 52 * u, 28 * u);
    ctx.fillStyle = hot;
    for (const s of [-1, 1]) ctx.fillRect(cx + (s * 32 - 6) * u, g + 6 * u, 12 * u, 20 * u);
  } else {
    ctx.fillStyle = "#555d6e";
    ctx.fillRect(cx - 17 * u, top - 46 * u, 34 * u, 46 * u);
    ctx.fillStyle = hot;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.roundRect(cx - 34 * u, top - (44 - i * 8) * u, 68 * u, 6 * u, 3 * u);
      ctx.fill();
    }
    const r = 7.2 * mm;
    const y = top + levitator.gap * 1000 * mm + r;
    const g = ctx.createRadialGradient(cx - r * 0.35, y - r * 0.4, r * 0.1, cx, y, r);
    g.addColorStop(0, "#f2f4f9");
    g.addColorStop(1, "#6a7286");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, y, r, 0, 7);
    ctx.fill();
    // The wanted gap.
    ctx.strokeStyle = C.dim;
    ctx.lineWidth = u;
    ctx.setLineDash([5 * u, 4 * u]);
    ctx.beginPath();
    ctx.moveTo(cx - 60 * u, top + rig.gap * 1000 * mm);
    ctx.lineTo(cx + 60 * u, top + rig.gap * 1000 * mm);
    ctx.stroke();
    ctx.setLineDash([]);
    ui.text("wanted", cx / u + 64, (top + rig.gap * 1000 * mm) / u + 3, { size: 9.5, colour: C.dim });
  }
  ui.text("Magnetic Levitation", 12, 20, { size: 13, bold: true });
  const said = levitator.state === "stuck" ? "it stuck to the magnet" : levitator.state === "fallen" ? "it fell" : on ? `gap ${(levitator.gap * 1000).toFixed(2)} mm, ${amps.toFixed(2)} A (${hover(rig).toFixed(2)} A balances its weight)` : "a steady current: balanced for a moment, held by nothing";
  ui.text(said, 12, 35, { size: 11, colour: levitator.state === "up" ? C.dim : C.warning });

  // The map of gains, in multiples of what is needed.
  const x0 = left + 6;
  const w = ui.w - x0 - 10;
  const h = (ui.h - 40) * 0.44;
  map = { x: x0 + 34, y: 42, w: w - 48, h: h - 54, p: 5, d: 20 };
  ui.box(x0, 12, w, h);
  ui.text("Gains that hold it (click to choose)", x0 + 9, 27, { size: 11, bold: true });
  ctx.fillStyle = "rgba(0, 168, 136, 0.28)";
  ctx.beginPath();
  // D > τ P in the units of the sliders is d > p, and P > 1. Reading the gap only so often eats into both.
  const px = (p: number): number => (map.x + (p / map.p) * map.w) * u;
  const py = (d: number): number => (map.y + map.h - (d / map.d) * map.h) * u;
  ctx.moveTo(px(1), py(map.d));
  ctx.lineTo(px(1), py(1));
  ctx.lineTo(px(map.p), py(map.p));
  ctx.lineTo(px(map.p), py(map.d));
  ctx.fill();
  ctx.strokeStyle = C.grid;
  ctx.lineWidth = u;
  ctx.strokeRect(map.x * u, map.y * u, map.w * u, map.h * u);
  for (let p = 0; p <= map.p; p++) ui.text(String(p), px(p) / u, map.y + map.h + 13, { size: 9.5, colour: C.dim, align: "center" });
  for (let d = 0; d <= map.d; d += 5) ui.text(String(d), map.x - 5, py(d) / u + 3, { size: 9.5, colour: C.dim, align: "right" });
  ui.text("P: answer to distance (1 matches the magnet's own pull)", map.x + map.w / 2, map.y + map.h + 26, { size: 9.5, colour: C.dim, align: "center" });
  ui.text("D: answer to speed", map.x + 6, map.y + 13, { size: 9.5, colour: C.dim });
  ctx.fillStyle = on ? C.warning : C.dim;
  ctx.beginPath();
  ctx.arc(clamp(px(gains.p / unit), map.x * u, (map.x + map.w) * u), clamp(py(gains.d / (rig.lag * unit)), map.y * u, (map.y + map.h) * u), 5 * u, 0, 7);
  ctx.fill();
  const y1 = 12 + h + 8;
  const each = (ui.h - y1 - 26) / 2 - 4;
  const x = { min: trail.t[0] ?? 0, max: Math.max((trail.t[0] ?? 0) + 3 / slow, levitator.time) };
  ui.chart(x0, y1, w, each, { title: "Gap (mm)", series: [{ name: "", colour: C.blue, x: trail.t, y: trail.gap }], x, y: { min: 0, max: Math.max(rig.gap * 2000, Math.min(50, Math.max(...trail.gap, 0) * 1.1)) }, unit: "s", limits: [{ y: rig.gap * 1000, name: "wanted" }] });
  ui.chart(x0, y1 + each + 6, w, each, { title: "Current (A)", series: [{ name: "", colour: C.orange, x: trail.t, y: trail.amps }], x, y: { min: 0, max: Math.max(hover(rig) * 2, ...trail.amps) * 1.1 }, unit: "s" });
  ui.hint(train ? "click the train to load it for a moment" : "click the ball to knock it down");
}

export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (event.kind !== "down") return;
  const x = event.x / lab.pixelRatio;
  const y = event.y / lab.pixelRatio;
  if (x >= map.x && x <= map.x + map.w && y >= map.y && y <= map.y + map.h) chosen = { p: ((x - map.x) / map.w) * map.p, d: ((map.y + map.h - y) / map.h) * map.d };
  else if (x < lab.width / lab.pixelRatio / 2.2) push = num(lab.params as Params, "knock", 3);
}
