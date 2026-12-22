/// <reference path="../../../sdk/web/simlab.d.ts" />
// Wing in the Tunnel: lift and the drag that comes with it, worked out by the
// vortex lattice (vortices.ts) the moment anything changes, with the wake
// rolling up behind and smoke carried by the same vortices. A second wing
// can fly ahead, and the ground can come close.

import { C, css, diverging, num, type Params, Ui } from "../shared/kit.ts";
import { box, type V3, View3 } from "../shared/view3.ts";
import { ACROSS, ALONG, build, type Loads, loads, rollUp, settle, type Shape, SPAN, type Thread, windAt, type Wing } from "./vortices.ts";

/** Smoke: threads let go in front of the wing, and pieces each is followed for. */
const SMOKE: [number, number] = [23, 3];
const REACH = 5;

let view: View3;
let built = "";
let wings: Wing[] = [];
let ground = false;
let result: Loads = { lift: 0, drag: 0, y: [], local: [] };
let sheets: Thread[][] = [];
/** Lift and drag of this wing at angles from −6° to 16°, for the chart. */
let polar: { lift: number[]; drag: number[] } = { lift: [], drag: [] };
let smoke: { points: Float32Array; speed: Float32Array; n: number }[] = [];
/** Smoke threads still to be followed: a few a frame, so changing a slider stays smooth. */
let queue: V3[] = [];

export function setup(lab: Lab): void {
  view = new View3(lab, { target: [0.9, 0.42, 0.1], distance: 3.9, yaw: 47, pitch: 24, fov: 38 });
  view.reach = 4;
}

const wall = (profile: number, lift: number): number => profile + 0.006 * lift * lift; // skin friction and a little more with lift

function make(params: Params): void {
  const height = num(params, "height", 0.6);
  ground = params.ground === true;
  const attack = num(params, "attack", 5);
  const shape = (over: Partial<Shape>): Shape => ({
    aspect: num(params, "aspect", 8),
    taper: num(params, "taper", 0.6),
    sweep: num(params, "sweep", 0),
    washout: num(params, "washout", 0),
    attack,
    flap: num(params, "flap", 0),
    at: [0, 0, height],
    ...over,
  });
  const lead = String(params.other);
  const make_ = (a: number): Wing[] => {
    const list = [build(shape({ attack: a }))];
    if (lead !== "None") list.push(build(shape({ attack: 5, flap: 0, at: [-num(params, "ahead", 2.5), lead === "Ahead and to the side" ? SPAN * 0.95 : 0, height] })));
    settle(list, ground);
    return list;
  };
  wings = make_(attack);
  result = loads(wings, wings[0]!, ground);
  // Everything is in proportion to the slopes, so two angles give the whole curve.
  const at = (a: number): Loads => {
    const list = make_(a);
    return loads(list, list[0]!, ground);
  };
  const [p, q] = [at(0), at(10)];
  polar = { lift: [], drag: [] };
  // Lift is a straight line; drag a parabola through three points.
  const m = at(5);
  for (let a = -8; a <= 16; a += 0.5) {
    const t = a / 10;
    const lift = p.lift + (q.lift - p.lift) * t;
    const drag = p.drag * (1 - t) * (1 - 2 * t) + q.drag * t * (2 * t - 1) + 4 * m.drag * t * (1 - t);
    polar.lift.push(lift);
    polar.drag.push((drag + wall(0.008, lift)) * 100);
  }
  sheets = wings.map((w) => rollUp(w, ground, 90, REACH + 1));
  smoke = [];
  queue = [];
  const x = (lead === "None" ? 0 : -num(params, "ahead", 2.5)) - 0.9;
  for (let j = 0; j < SMOKE[1]; j++) for (let i = 0; i < SMOKE[0]; i++) queue.push([x, (i / (SMOKE[0] - 1) - 0.5) * SPAN * 1.45, height + (j - (SMOKE[1] - 1) / 2) * 0.085 + 0.02]);
}

/** Follows one thread of smoke downwind, by the midpoint rule. */
function follow(from: V3): { points: Float32Array; speed: Float32Array; n: number } {
  const n = 110;
  const points = new Float32Array(n * 3);
  const speed = new Float32Array(n);
  let p: V3 = [...from];
  const h = (REACH + 1.5 - from[0]) / n;
  for (let i = 0; i < n; i++) {
    const u = windAt(wings, ground, ...p);
    const m = windAt(wings, ground, p[0] + (u[0] * h) / 2, p[1] + (u[1] * h) / 2, p[2] + (u[2] * h) / 2);
    points.set(p, i * 3);
    speed[i] = Math.hypot(...m);
    p = [p[0] + m[0] * h, p[1] + m[1] * h, Math.max(ground ? 0.004 : -9, p[2] + m[2] * h)];
  }
  return { points, speed, n };
}

/** The tunnel's axes (x downwind, y along the span, z up) in the view's (y up). */
const V = (x: number, y: number, z: number): V3 => [x, z, y];

/** The wing as a solid: a thin aerofoil along each strip, tilted, coloured by the lift each panel carries. */
function mesh(w: Wing, painted: boolean): { positions: number[]; normals: number[]; colours: number[] } {
  const positions: number[] = [];
  const normals: number[] = [];
  const colours: number[] = [];
  const at = (i: number, j: number): number => (i * (ACROSS + 1) + j) * 3;
  const N = 12;
  const section = (j: number): { top: V3[]; under: V3[] } => {
    const front = w.corners[at(0, j)]!;
    const back = w.corners[at(ALONG, j)]!;
    const y = w.corners[at(0, j) + 1]!;
    const c = back - front;
    const s = Math.abs(y - w.shape.at[1]) / (SPAN / 2);
    const a = ((w.shape.attack - w.shape.washout * s) * Math.PI) / 180;
    const f = s < 0.6 ? (w.shape.flap * Math.PI) / 180 : 0;
    const quarter = front + c / 4;
    const put = (u: number, t: number): V3 => {
      // The flap turns about three quarters of the chord, then the whole section about its quarter.
      let x = (u - 0.25) * c;
      let z = t * c;
      if (u > 0.75) {
        const d = (u - 0.75) * c;
        x = 0.5 * c + d * Math.cos(f) + z * Math.sin(f);
        z = z * Math.cos(f) - d * Math.sin(f);
      }
      return V(quarter + x * Math.cos(a) + z * Math.sin(a), y, w.shape.at[2] + z * Math.cos(a) - x * Math.sin(a));
    };
    const top: V3[] = [];
    const under: V3[] = [];
    for (let k = 0; k <= N; k++) {
      const u = 0.5 - 0.5 * Math.cos((Math.PI * k) / N);
      const t = 5 * 0.1 * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1036 * u ** 4);
      top.push(put(u, t));
      under.push(put(u, -t));
    }
    return { top, under };
  };
  const strips = Array.from({ length: ACROSS + 1 }, (_, j) => section(j));
  const quad = (a: V3, b: V3, c: V3, d: V3, colour: number[]): void => {
    const u: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const v: V3 = [d[0] - b[0], d[1] - b[1], d[2] - b[2]];
    const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1;
    for (const p of [a, b, c, a, c, d]) {
      positions.push(...p);
      normals.push(n[0] / l, n[1] / l, n[2] / l);
      colours.push(...colour);
    }
  };
  for (let j = 0; j < ACROSS; j++) {
    for (let k = 0; k < N; k++) {
      const u = 0.5 - 0.5 * Math.cos((Math.PI * (k + 0.5)) / N);
      const i = Math.min(ALONG - 1, Math.floor(u * ALONG));
      const g = w.gamma[i * ACROSS + j]! - (i > 0 ? w.gamma[(i - 1) * ACROSS + j]! : 0);
      // The jump in pressure from under the panel to over it.
      const jump = (2 * g) / (w.corners[at(i + 1, j)]! - w.corners[at(i, j)]!);
      const c = painted ? diverging(-jump / 2.2).map((v) => v / 255) : [0.42, 0.45, 0.52];
      const d = painted ? diverging(jump / 2.2).map((v) => v / 255) : [0.42, 0.45, 0.52];
      const a = strips[j]!;
      const b = strips[j + 1]!;
      quad(a.top[k]!, a.top[k + 1]!, b.top[k + 1]!, b.top[k]!, c);
      quad(a.under[k]!, b.under[k]!, b.under[k + 1]!, a.under[k + 1]!, d);
    }
  }
  return { positions, normals, colours };
}

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const { smoke: _s, wake: _w, ...rest } = params;
  const key = JSON.stringify(rest);
  if (key !== built) {
    built = key;
    make(params);
    view.mesh("wing", mesh(wings[0]!, true));
    if (wings[1]) view.mesh("other", mesh(wings[1], false));
    view.mesh("sting", box([-0.012, 0, -0.012], [0.012, 1, 0.012]));
  }
  const started = performance.now();
  while (queue.length && performance.now() - started < 8) smoke.push(follow(queue.shift()!));

  view.begin(lab);
  const height = wings[0]!.shape.at[2];
  view.floor(ground ? 0 : Math.min(0, height - 0.6) - 0.02, ground ? [0.36, 0.38, 0.44] : [0.17, 0.18, 0.22]);
  view.draw("wing", { gloss: 0.4 });
  if (wings[1]) view.draw("other", { gloss: 0.3 });

  // Lines: the smoke, brighter where it is faster, and the wake's threads.
  const segments = smoke.reduce((n, s) => n + (s.n - 1) * 2, 0) + sheets.reduce((n, s) => n + s.length * 180, 0);
  const at = new Float32Array(segments * 3);
  const colour = new Float32Array(segments * 4);
  let k = 0;
  const line = (p: Float32Array, i: number, r: number, g: number, b: number, a: number): void => {
    for (const e of [i, i + 1]) {
      at.set(V(p[e * 3]!, p[e * 3 + 1]!, p[e * 3 + 2]!), k * 3);
      colour.set([r, g, b, a], k * 4);
      k++;
    }
  };
  if (params.smoke !== false) {
    const drift = lab.time * 0.9;
    for (const s of smoke) {
      for (let i = 0; i + 1 < s.n; i++) {
        const t = Math.max(-1, Math.min(1, (s.speed[i]! - 1) * 6));
        // Puffs run along each thread, so the smoke is seen to move.
        const puff = 0.35 + 0.65 * (0.5 + 0.5 * Math.cos(2 * Math.PI * (s.points[i * 3]! * 1.1 - drift)));
        line(s.points, i, 0.72 + 0.28 * t, 0.8 - 0.1 * Math.abs(t), 0.92 - 0.3 * t, 0.42 * puff);
      }
    }
  }
  if (params.wake !== false) {
    for (const sheet of sheets) {
      const most = Math.max(...sheet.map((t) => Math.abs(t.strength))) || 1;
      for (const t of sheet) {
        const [r, g, b] = t.strength > 0 ? [1, 0.62, 0.3] : [0.35, 0.7, 1];
        for (let i = 0; i < 90; i++) line(t.points, i, r!, g!, b!, (0.35 + 0.65 * Math.sqrt(Math.abs(t.strength / most))) * (1 - i / 100));
      }
    }
  }
  view.lines(at, colour, k);
  view.end(lab);

  view.overlay(lab, (ctx) => {
    const ui = new Ui(ctx, lab);
    const total = result.drag + wall(0.008, result.lift);
    const angle = num(params, "attack", 5);
    const worst = Math.max(...result.local.map(Math.abs));
    const bottom = ui.panel(10, 10, 214, "Wing in the Tunnel", `${angle}° nose-${angle < 0 ? "down" : "up"}, aspect ratio ${wings[0]!.shape.aspect}`, [
      [result.lift < 0 ? "downforce coefficient" : "lift coefficient", Math.abs(result.lift).toFixed(3)],
      ["drag from lift", result.drag.toFixed(4)],
      ["drag, with the skin's", total.toFixed(4)],
      ["lift over drag", (Math.abs(result.lift) / total).toFixed(1)],
      ["span efficiency", result.drag > 1e-5 ? (result.lift ** 2 / (Math.PI * wings[0]!.shape.aspect * result.drag)).toFixed(2) : "–"],
    ]);
    if (worst > 1.35) ui.text("a real wing would be stalling here", 19, bottom + 14, { size: 10.5, colour: C.warning });
    const w = 214;
    const y = result.y.map((v) => (v / (SPAN / 2)) * 100);
    // The ideal: the same lift shared out as half an ellipse.
    const ideal = result.y.map((v) => (4 / Math.PI) * result.lift * Math.sqrt(Math.max(0, 1 - (2 * v / SPAN) ** 2)));
    const all = [...result.local, ...ideal, 0];
    ui.chart(ui.w - w - 10, 10, w, 124, {
      title: "Lift along the span",
      series: [{ name: "this wing", colour: C.blue, x: y, y: result.local }, { name: "least drag", colour: C.orange, x: y, y: ideal, width: 1.4 }],
      x: { min: -100, max: 100 },
      y: { min: Math.min(...all) * 1.1, max: Math.max(...all) * 1.15 + 0.01 },
      unit: "%",
    });
    ui.chart(ui.w - w - 10, 140, w, 124, {
      title: "Drag (hundredths) against lift",
      series: [{ name: "", colour: C.violet, x: polar.lift, y: polar.drag }, { name: "", colour: C.warning, x: [result.lift], y: [total * 100], dots: true, width: 4 }],
      x: { min: polar.lift[0]!, max: polar.lift[polar.lift.length - 1]! },
      y: { min: 0, max: Math.max(...polar.drag) * 1.05 },
    });
    ui.legend(12, ui.h - 24, [["sucked", css(diverging(-0.9))], ["pushed", css(diverging(0.9))]]);
    ui.hint("drag to look · scroll to go nearer · orange and blue threads turn opposite ways");
  }, 6);
}

export function pointer(event: LabPointerEvent): void {
  view.pointer(event);
}
