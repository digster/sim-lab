/// <reference path="../../../sdk/web/simlab.d.ts" />
// The full car (model.ts) driven along a road in 3D (view.ts): the road's
// centre line is built from its curvature, its surface from its heights;
// the car's body is drawn rolled and pitched (both magnified twice) at its
// height over the wheels, each wheel at its own; the panel in the corner
// gives the lateral acceleration, the roll against the steady-roll formula,
// the pitch and the tyres' loads, with the last 6 s of roll. A run starts
// again at the road's end (its measures logged); R starts it again.

import { G, STEP } from "../shared/constants.ts";
import { corners, type FullCar, make, type Road, rollStiffness, roadFor, steadyRoll } from "./model.ts";
import { box, frame, type Geometry, View, wheel } from "./view.ts";

/** How much the drawing magnifies roll and pitch. */
const MAGNIFY = 2;
/** The centre of gravity's height over the road when still (m), and the wheels' radius. */
const RIDE = 0.55;
const RADIUS = 0.31;
const PANEL = [260, 196];

let view: View;
let car: FullCar;
let road: Road;
let speed = 19;
let time = 0;
let built = "";
let line: { x: number[]; y: number[]; heading: number[] } = { x: [], y: [], heading: [] };
let history: [number, number, number][] = [];
let peakRoll = 0;
let frames = 0;

/** The centre line every 0.2 m: its plan position and heading, from integrating the curvature. */
function centreLine(r: Road): typeof line {
  const out = { x: [0], y: [0], heading: [0] };
  const ds = 0.2;
  for (let i = 1; i * ds <= r.length; i++) {
    const s = (i - 0.5) * ds;
    const h = out.heading[i - 1]! + r.curvature(s) * ds;
    out.heading.push(h);
    out.x.push(out.x[i - 1]! + Math.cos((h + out.heading[i - 1]!) / 2) * ds);
    out.y.push(out.y[i - 1]! + Math.sin((h + out.heading[i - 1]!) / 2) * ds);
  }
  return out;
}

/** Where the centre line is at s: [x, y, heading]. */
function at(s: number): [number, number, number] {
  const f = Math.max(0, Math.min(line.x.length - 1.001, s / 0.2));
  const i = Math.floor(f);
  const t = f - i;
  const lerp = (a: number[]): number => a[i]! + (a[i + 1]! - a[i]!) * t;
  return [lerp(line.x), lerp(line.y), lerp(line.heading)];
}

/** The road's surface as a mesh: rows every 0.2 m, columns across to a grass verge 8 m out. */
function roadMesh(r: Road): Geometry {
  const across = [-8, -5, -3.5, -2.5, -1.2, -0.4, 0, 0.4, 1.2, 2.5, 3.5, 5, 8];
  const g: Geometry = { positions: [], normals: [], road: [], indices: [] };
  const rows = line.x.length;
  for (let i = 0; i < rows; i++) {
    const s = i * 0.2;
    const x = line.x[i]!;
    const y = line.y[i]!;
    const h = line.heading[i]!;
    for (const n of across) {
      const height = Math.abs(n) > 6 ? -0.4 : r.height(s, n);
      // WebGL's world: X = x, Y up, Z = −y.
      g.positions.push(x - Math.sin(h) * n, height, -(y + Math.cos(h) * n));
      g.normals.push(0, 1, 0);
      g.road!.push(s, n);
    }
    if (i > 0) {
      const a = (i - 1) * across.length;
      const b = i * across.length;
      for (let k = 0; k < across.length - 1; k++) g.indices.push(a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1);
    }
  }
  return g;
}

function build(lab: Lab): void {
  built = JSON.stringify(lab.params);
  speed = (typeof lab.params.speed === "number" ? lab.params.speed : 70) / 3.6;
  road = roadFor(lab.params.scene);
  car = make(lab.params);
  line = centreLine(road);
  view.mesh("road", roadMesh(road));
  time = 0;
  history = [];
  peakRoll = 0;
}

export function setup(lab: Lab): void {
  view = new View(lab, Math.round(PANEL[0]! * lab.pixelRatio), Math.round(PANEL[1]! * lab.pixelRatio));
  // The body: a slab and a cabin, in the mesh's axes (forward, up, left),
  // from the centre of gravity.
  const body = box(-2.3, -0.3, -0.88, 2.3, 0.3, 0.88);
  box(-1.3, 0.3, -0.78, 0.9, 0.78, 0.78, body);
  view.mesh("body", body);
  view.mesh("wheel", wheel(RADIUS, 0.22));
  view.mesh("ground", { positions: [-2000, -0.45, -2000, 2000, -0.45, -2000, 2000, -0.45, 2000, -2000, -0.45, 2000], normals: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], indices: [0, 1, 2, 0, 2, 3] });
  build(lab);
}

/** The panel: numbers and the last 6 s of roll, drawn in 2D. */
function panel(lab: Lab, ay: number): void {
  const ctx = view.panelCtx;
  const pr = lab.pixelRatio;
  const W = view.panel.width;
  const H = view.panel.height;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "rgba(16, 19, 26, 0.88)";
  ctx.fillRect(0, 0, W, H);
  const font = (size: number, weight = ""): string => `${weight} ${Math.round(size * pr)}px -apple-system, system-ui, sans-serif`.trim();
  ctx.fillStyle = "rgba(215, 220, 230, 0.92)";
  ctx.font = font(12, "600");
  ctx.fillText(`Full car: ${road.name.toLowerCase()}, ${Math.round(speed * 3.6)} km/h`, 10 * pr, 18 * pr);
  const p = car.p;
  const roll = car.s[4]!;
  const stiff = rollStiffness(p);
  const statics = corners(p).map(([x]) => ((p.mass * (x > 0 ? p.b : p.a)) / (p.a + p.b) / 2 + p.mu) * G);
  const rows: [string, string][] = [
    ["lateral", `${(ay / G).toFixed(2)} g`],
    ["roll", `${((roll * 180) / Math.PI).toFixed(2)}° (steady: ${((steadyRoll(p, ay) * 180) / Math.PI).toFixed(2)}°)`],
    ["pitch, heave", `${((car.s[2]! * 180) / Math.PI).toFixed(2)}°, ${(car.s[0]! * 1000).toFixed(0)} mm`],
    ["tyre loads", car.loads.map((l, i) => `${Math.round((l / statics[i]!) * 100)}%`).join("  ")],
    ["roll stiffness", `${Math.round((stiff.front / stiff.total) * 100)}% front, ${(stiff.total / 1000).toFixed(0)} kN m/rad`],
  ];
  ctx.font = font(10);
  rows.forEach(([k, v], i) => {
    const y = (38 + i * 15) * pr;
    ctx.fillStyle = "rgba(160, 168, 184, 0.85)";
    ctx.fillText(k, 10 * pr, y);
    ctx.fillStyle = "rgba(215, 220, 230, 0.92)";
    ctx.fillText(v, 88 * pr, y, W - 96 * pr);
  });
  // Roll (yellow) against the steady formula for the moment's lateral
  // acceleration (grey), the last 6 s, ±4°.
  const gx = 10 * pr;
  const gw = W - 20 * pr;
  const gy = 116 * pr;
  const gh = H - gy - 18 * pr;
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.lineWidth = pr;
  ctx.beginPath();
  ctx.moveTo(gx, gy + gh / 2);
  ctx.lineTo(gx + gw, gy + gh / 2);
  ctx.stroke();
  const t1 = history.length > 0 ? history[history.length - 1]![0] : 0;
  const trace = (k: 1 | 2, colour: string): void => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1.6 * pr;
    ctx.beginPath();
    history.forEach((row, i) => {
      const x = gx + ((row[0] - (t1 - 6)) / 6) * gw;
      const y = gy + gh / 2 - Math.max(-1, Math.min(1, (row[k] * 180) / Math.PI / 4)) * (gh / 2);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  };
  trace(2, "rgba(160, 168, 184, 0.7)");
  trace(1, "#ffd166");
  ctx.font = font(9);
  ctx.fillStyle = "#ffd166";
  ctx.fillText("roll, last 6 s (±4°)", gx, gy - 4 * pr);
  ctx.fillStyle = "rgba(160, 168, 184, 0.85)";
  ctx.fillText("steady formula", gx + 110 * pr, gy - 4 * pr);
  ctx.fillText(`roll and pitch drawn ×${MAGNIFY}`, gx, H - 6 * pr);
}

export function draw(lab: Lab): void {
  if (JSON.stringify(lab.params) !== built) build(lab);
  if (speed * time > road.length - 40) {
    console.log(`Full car, ${road.name.toLowerCase()} at ${Math.round(speed * 3.6)} km/h: largest roll ${((peakRoll * 180) / Math.PI).toFixed(2)}°`);
    build(lab);
  }
  const p = car.p;
  const at4 = corners(p);
  const steps = Math.max(1, Math.round(Math.min(lab.delta, 0.05) / STEP));
  let ay = 0;
  for (let i = 0; i < steps; i++) {
    time += STEP;
    const s = speed * time;
    ay = speed * speed * road.curvature(s);
    car.step(
      STEP,
      at4.map(([x, y]) => road.height(s + x, y)),
      ay,
    );
    peakRoll = Math.max(peakRoll, Math.abs(car.s[4]!));
  }
  history.push([time, car.s[4]!, steadyRoll(p, ay)]);
  while (history.length > 0 && history[0]![0] < time - 6) history.shift();

  // Where the car is, and its axes in WebGL's world.
  const s = speed * time;
  const [x, y, psi] = at(s);
  const f: [number, number, number] = [Math.cos(psi), 0, -Math.sin(psi)];
  const l: [number, number, number] = [-Math.sin(psi), 0, -Math.cos(psi)];
  const toWorld = (cf: number, cl: number, cu: number): [number, number, number] => [cf * f[0] + cl * l[0], cu, cf * f[2] + cl * l[2]];
  const eye: [number, number, number] = [x - 8.5 * f[0] - 2.5 * l[0], RIDE + 3.2 + car.s[0]!, -y - 8.5 * f[2] - 2.5 * l[2]];
  const look: [number, number, number] = [x + 4 * f[0], RIDE + car.s[0]!, -y + 4 * f[2]];
  view.begin(lab, eye, look);
  view.draw("ground", frame([1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]), 2, [0, 0, 0]);
  view.draw("road", frame([1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]), 1, [0, 0, 0]);
  // The body: pitched (nose up) and rolled (left side up), both magnified.
  const th = MAGNIFY * car.s[2]!;
  const ph = MAGNIFY * car.s[4]!;
  const F = toWorld(Math.cos(th), 0, Math.sin(th));
  const L = toWorld(-Math.sin(ph) * Math.sin(th), Math.cos(ph), Math.sin(ph) * Math.cos(th));
  const U = toWorld(-Math.cos(ph) * Math.sin(th), -Math.sin(ph), Math.cos(ph) * Math.cos(th));
  view.draw("body", frame(F, U, L, [x, RIDE + car.s[0]!, -y]), 0, [0.85, 0.42, 0.18]);
  // The wheels, upright, at their own heights; the front ones steered along the road.
  const steer = Math.atan((p.a + p.b) * road.curvature(s));
  at4.forEach(([cx, cy], i) => {
    const o = toWorld(cx, cy, 0);
    const turn = i < 2 ? steer : 0;
    const wf = toWorld(Math.cos(turn), Math.sin(turn), 0);
    const wl = toWorld(-Math.sin(turn), Math.cos(turn), 0);
    view.draw("wheel", frame(wf, [0, 1, 0], wl, [x + o[0], RADIUS + car.s[6 + i]!, -y + o[2]]), 0, [0.08, 0.08, 0.09]);
  });
  // The panel, redrawn at about 15 Hz.
  frames++;
  const fresh = frames % 4 === 1;
  if (fresh) panel(lab, ay);
  view.showPanel(lab, 12 * lab.pixelRatio, 12 * lab.pixelRatio, 1, fresh);
}

export function key(event: LabKeyEvent, lab: Lab): void {
  if (event.kind === "down" && event.code === "KeyR") build(lab);
}
