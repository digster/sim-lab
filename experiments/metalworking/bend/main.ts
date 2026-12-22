/// <reference path="../../../sdk/web/simlab.d.ts" />
// Bending a Bar: a flat bar in a vice, bent by a machine to an angle or by
// you, let go, and found to spring back. Its thickness is drawn in layers,
// each in the colour of its stress, so that what is locked in after it is let
// go can be seen.

import { C, clamp, css, diverging, num, type Params, Plane, Ui } from "../shared/kit.ts";
import { glow, metal, stiff, strong } from "../shared/metal.ts";
import { ALONG, Bar, LAYERS } from "./bar.ts";

const LENGTH = 0.4;
/** How many times thicker than it is the bar is drawn. */
const FAT = 2.4;
const GRIP = 3e5;

let bar: Bar;
let made = "";
const plane = new Plane(-0.03, -0.06, 0.43, 0.32);
let hand: { held: number; x: number; y: number } | null = null;
let torch: number | null = null;
let touched = false;

/** The bending machine: carries the bar's end round an arc until it has turned far enough, holds, and lets go. */
let machine = { phase: "heat" as "heat" | "bend" | "hold" | "let go" | "look", clock: 0, arc: 0, grip: 0 };
let aim = 0;
const tries: { aimed: number; got: number }[] = [];
const loop = { x: [] as number[], y: [] as number[] };

function fresh(params: Params): void {
  bar = new Bar(metal(String(params.metal)), LENGTH, num(params, "thick", 10) / 1000);
  bar.hot.fill(num(params, "furnace", 20));
  hand = null;
  machine = { phase: "bend", clock: 0, arc: 0, grip: GRIP };
  loop.x.length = loop.y.length = 0;
}
const degrees = (): number => (bar.turned() * 180) / Math.PI;

/** Where a bar bent evenly through `a` radians would have its end. */
function arc(a: number): [number, number] {
  if (a < 1e-3) return [LENGTH, 0];
  const r = LENGTH / a;
  return [r * Math.sin(a), r * (1 - Math.cos(a))];
}

function work(params: Params, dt: number): void {
  machine.clock += dt;
  const target = num(params, "angle", 90);
  if (machine.phase === "bend") {
    machine.arc += dt * 0.75;
    bar.pull(ALONG, ...arc(machine.arc), GRIP);
    if (degrees() >= aim || machine.arc > 4.2) machine = { ...machine, phase: "hold", clock: 0 };
  } else if (machine.phase === "hold") {
    if (machine.clock > 0.5) machine = { ...machine, phase: "let go", clock: 0 };
  } else if (machine.phase === "let go") {
    machine.grip *= Math.exp(-dt * 14);
    bar.pull(ALONG, ...arc(machine.arc), machine.grip);
    if (machine.grip < 1) {
      bar.free();
      tries.push({ aimed: aim, got: degrees() });
      if (tries.length > 5) tries.shift();
      machine = { ...machine, phase: "look", clock: 0 };
    }
  } else if (machine.clock > 3) {
    // Next bar: aim further by as much as this one fell short.
    if (params.learn !== false) aim = clamp(aim + (target - degrees()), 5, 200);
    fresh(params);
  }
}

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const key = JSON.stringify([params.metal, params.thick, params.furnace, params.angle, params.learn]);
  if (key !== made) {
    made = key;
    tries.length = 0;
    aim = num(params, "angle", 90);
    touched = false;
    fresh(params);
  }
  const dt = Math.min(lab.delta, 0.05);
  bar.warm(dt * num(params, "quick", 4), torch === null ? null : { at: torch, power: 1.6e6 });
  if (hand) bar.pull(hand.held, hand.x, hand.y, 4e4);
  else if (touched) bar.free();
  else work(params, dt);

  // The place that is bent hardest, and its loop of moment against curvature.
  let worst = 0;
  bar.curve.forEach((c, i) => {
    if (Math.abs(c) > Math.abs(bar.curve[worst]!)) worst = i;
  });
  const first = 0;
  const lx = loop.x[loop.x.length - 1];
  const ly = loop.y[loop.y.length - 1];
  const nx = bar.curve[first]!;
  const ny = bar.moment[first]!;
  if (lx === undefined || Math.abs(lx - nx) > 0.02 || Math.abs(ly! - ny) > 1) {
    loop.x.push(nx);
    loop.y.push(ny);
    if (loop.x.length > 1500) {
      loop.x.shift();
      loop.y.shift();
    }
  }

  const ui = Ui.begin(lab);
  const { ctx } = ui;
  const u = lab.pixelRatio;
  const side = 236;
  plane.fit(lab, [10, 112, side + 18, 44]);
  const show = String(params.show);
  const limit = bar.metal.yield;

  // The vice.
  const s = plane.scale;
  const t = bar.thick * FAT;
  ctx.fillStyle = "#4a5160";
  ctx.fillRect(plane.x(-0.05), plane.y(t / 2 + 0.035), 0.05 * s, 0.034 * s);
  ctx.fillRect(plane.x(-0.05), plane.y(-t / 2 - 0.001), 0.05 * s, 0.034 * s);
  ctx.fillStyle = css(glow(bar.hot[0]!));
  ctx.fillRect(plane.x(-0.05), plane.y(t / 2), 0.05 * s, t * s);

  // The bar, layer by layer.
  const joint = (i: number): [number, number, number, number] => {
    const a = Math.max(0, i - 1);
    const b = Math.min(ALONG, i + 1);
    const dx = bar.x[b]! - bar.x[a]!;
    const dy = bar.y[b]! - bar.y[a]!;
    const l = Math.hypot(dx, dy) || 1;
    return [bar.x[i]!, bar.y[i]!, -dy / l, dx / l];
  };
  for (let i = 0; i < ALONG; i++) {
    const p = joint(i);
    const q = joint(i + 1);
    for (let j = -LAYERS; j < LAYERS; j++) {
      const layer = j < 0 ? -1 - j : j;
      const k = i * LAYERS + layer;
      // The tables hold the outside of a left-hand bend; the other half is its opposite.
      const sign = j < 0 ? 1 : -1;
      const colour = show === "Heat" ? glow(bar.hot[i]!) : show === "Lasting stretch" ? mix(bar.worked[k]! / 0.05) : diverging((sign * bar.stress[k]!) / limit);
      const a = (j / LAYERS) * (t / 2);
      const b = ((j + 1.15) / LAYERS) * (t / 2);
      ctx.fillStyle = css(colour);
      ctx.beginPath();
      ctx.moveTo(plane.x(p[0] + p[2] * a), plane.y(p[1] + p[3] * a));
      ctx.lineTo(plane.x(q[0] + q[2] * a), plane.y(q[1] + q[3] * a));
      ctx.lineTo(plane.x(q[0] + q[2] * b), plane.y(q[1] + q[3] * b));
      ctx.lineTo(plane.x(p[0] + p[2] * b), plane.y(p[1] + p[3] * b));
      ctx.fill();
    }
    if (show !== "Heat" && bar.hot[i]! > 480) {
      ctx.strokeStyle = css(glow(bar.hot[i]!), 0.9);
      ctx.lineWidth = 2 * u;
      for (const e of [-t / 2 - 0.002, t / 2 + 0.002]) {
        ctx.beginPath();
        ctx.moveTo(plane.x(p[0] + p[2] * e), plane.y(p[1] + p[3] * e));
        ctx.lineTo(plane.x(q[0] + q[2] * e), plane.y(q[1] + q[3] * e));
        ctx.stroke();
      }
    }
  }
  // The angle asked for, and the hand or the machine's jaw.
  const [ex, ey] = [bar.x[ALONG]!, bar.y[ALONG]!];
  if (!touched) {
    const a = (num(params, "angle", 90) * Math.PI) / 180;
    ctx.setLineDash([4 * u, 4 * u]);
    ctx.strokeStyle = C.dim;
    ctx.lineWidth = u;
    ctx.beginPath();
    ctx.moveTo(plane.x(ex), plane.y(ey));
    ctx.lineTo(plane.x(ex + 0.07 * Math.cos(a)), plane.y(ey + 0.07 * Math.sin(a)));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const grip = hand ? [bar.x[hand.held]!, bar.y[hand.held]!] : !touched && machine.phase !== "look" ? [ex, ey] : null;
  if (grip) {
    ctx.strokeStyle = C.warning;
    ctx.lineWidth = 2 * u;
    ctx.beginPath();
    ctx.arc(plane.x(grip[0]!), plane.y(grip[1]!), 9 * u, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (torch !== null) {
    const i = clamp(Math.floor(torch / bar.step), 0, ALONG - 1);
    const p = joint(i);
    const [fx, fy] = [plane.x(p[0] - p[2] * (t / 2 + 0.03)), plane.y(p[1] - p[3] * (t / 2 + 0.03))];
    const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, 26 * u);
    g.addColorStop(0, "rgba(150, 200, 255, 0.9)");
    g.addColorStop(0.4, "rgba(255, 170, 70, 0.5)");
    g.addColorStop(1, "rgba(255, 90, 20, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(fx, fy, 26 * u, 0, Math.PI * 2);
    ctx.fill();
  }

  const phase = hand ? "in your hand" : touched ? "let go" : machine.phase === "look" ? "let go: this is what is left" : machine.phase === "hold" ? "held" : machine.phase === "let go" ? "letting go…" : "the machine is bending it";
  const under = ui.panel(10, 10, 236, "Bending a Bar", phase, [
    ["turned through", `${degrees().toFixed(1)}°`],
    ["pull", `${Math.hypot(...bar.force) < 10 ? "none" : `${(Math.hypot(...bar.force) / 9.81).toFixed(0)} kgf`}`],
  ]);

  // Charts: across the thickness, and round the loop.
  const left = ui.w - side - 10;
  const across: Series2 = { name: "along the bar", colour: C.blue, x: [], y: [] };
  for (let j = LAYERS - 1; j >= 0; j--) {
    across.x.push(-bar.height(j) * 1000);
    across.y.push(bar.stress[worst * LAYERS + j]! / -1e6);
  }
  for (let j = 0; j < LAYERS; j++) {
    across.x.push(bar.height(j) * 1000);
    across.y.push(bar.stress[worst * LAYERS + j]! / 1e6);
  }
  const lowTable = tries.length > 0 && !touched;
  const each = (ui.h - 30 - (lowTable ? 78 : 0)) / 2 - 8;
  const top = (limit / 1e6) * 1.5;
  ui.chart(left, 10, side, each, {
    title: "Stress across the thickness (MPa)",
    series: [across, { name: "", colour: C.line, x: [-bar.thick * 500, bar.thick * 500], y: [0, 0], width: 1 }],
    x: { min: -bar.thick * 500, max: bar.thick * 500 },
    y: { min: -top, max: top },
    unit: "mm",
  });
  const reach = Math.max(2, ...loop.x.map(Math.abs));
  const most = Math.max(10, ...loop.y.map(Math.abs));
  ui.chart(left, 18 + each, side, each, {
    title: "Moment at the vice (N m) against bend",
    series: [
      { name: "", colour: C.orange, x: loop.x, y: loop.y },
      { name: "", colour: C.warning, x: [nx], y: [ny], dots: true },
    ],
    x: { min: Math.min(0, ...loop.x) * 1.05, max: reach * 1.05 },
    y: { min: Math.min(0, ...loop.y) * 1.1, max: most * 1.1 },
    unit: "1/m",
  });
  if (lowTable) {
    ui.panel(left, 26 + each * 2, side, "Tries", "", tries.slice(-3).map((q) => [`bent to ${q.aimed.toFixed(0)}°`, `came back to ${q.got.toFixed(1)}°`]));
  }
  if (show === "Stress") ui.legend(14, under + 8, [["squeezed", css(diverging(-0.9))], ["none", css(diverging(0))], ["stretched", css(diverging(0.9))]]);
  const share = strong(bar.hot[worst]!, bar.metal);
  if (bar.hot[worst]! > 60) ui.text(`${bar.hot[worst]!.toFixed(0)} °C where it bends: ${(share * 100).toFixed(0)}% of its strength, ${(stiff(bar.hot[worst]!, bar.metal) * 100).toFixed(0)}% of its stiffness`, 12, ui.h - 36, { size: 10.5, colour: C.dim });
  ui.hint(`drag the bar · Shift-drag: torch · R: new bar · thickness drawn ${FAT} times`);
}
interface Series2 {
  name: string;
  colour: string;
  x: number[];
  y: number[];
}
/** Grey to orange, for how much a layer has flowed. */
function mix(t: number): [number, number, number] {
  const s = clamp(t, 0, 1);
  return [90 + 160 * s, 96 + 50 * s, 108 - 60 * s];
}

/** The nearest joint to a place on the pane. */
function nearest(x: number, y: number): [number, number] {
  let best = 0;
  let far = Infinity;
  for (let i = 4; i <= ALONG; i++) {
    const d = Math.hypot(bar.x[i]! - x, bar.y[i]! - y);
    if (d < far) [best, far] = [i, d];
  }
  return [best, far];
}
export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (!bar) return;
  const [x, y] = plane.at(event.x, event.y);
  if (event.kind === "wheel") return;
  if (event.kind === "up" || event.kind === "leave") {
    hand = null;
    torch = null;
    return;
  }
  const [joint] = nearest(x, y);
  if (event.kind === "down") {
    if (lab.keys.has("ShiftLeft") || lab.keys.has("ShiftRight")) torch = joint * bar.step;
    else {
      touched = true;
      hand = { held: joint, x, y };
    }
  } else if (torch !== null) torch = joint * bar.step;
  else if (hand) {
    // Within the bar's reach, or it would be asked to stretch.
    const reach = hand.held * bar.step * 0.985;
    const l = Math.hypot(x, y);
    const k = l > reach ? reach / l : 1;
    hand.x = x * k;
    hand.y = y * k;
  }
}
export function key(event: LabKeyEvent, _lab: Lab): void {
  if (event.kind === "down" && event.code === "KeyR") made = "";
}
