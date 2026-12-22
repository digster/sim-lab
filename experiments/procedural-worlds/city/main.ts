/// <reference path="../../../sdk/web/simlab.d.ts" />
// A City by Cutting: one piece of land, cut by avenues, cut by streets, cut
// into plots, and built on.

import { num, type Params, random, Ui } from "../shared/kit.ts";
import { type Geometry, norm, View3 } from "../shared/view3.ts";
import { area, City, type P, type Plan } from "./lots.ts";

let view: View3;
let city: City;
let made = "";
let owed = 0;
let again = 0;
let built = -1;
let took = 0;

export function setup(lab: Lab): void {
  view = new View3(lab, { target: [0, 20, 0], distance: 720, yaw: 30, pitch: 32, fov: 34 });
  view.skyLow = [0.7, 0.76, 0.82];
  view.skyHigh = [0.6, 0.69, 0.8];
  view.sun = norm([0.6, 0.55, 0.4]);
  view.reach = 420;
}
const HOUSE: [number, number, number][] = [[0.78, 0.62, 0.5], [0.86, 0.78, 0.66], [0.7, 0.45, 0.36], [0.82, 0.74, 0.6], [0.66, 0.62, 0.58]];
const OFFICE: [number, number, number][] = [[0.52, 0.62, 0.72], [0.66, 0.7, 0.74], [0.42, 0.54, 0.66], [0.72, 0.72, 0.7]];

/** Everything as one mesh: a slab for every piece not yet cut, walls and roofs for what is built. */
function model(c: City, windows: boolean): Geometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const tri = (a: number[], b: number[], d: number[], n: number[], k: readonly number[]): void => {
    pos.push(a[0]!, a[1]!, a[2]!, b[0]!, b[1]!, b[2]!, d[0]!, d[1]!, d[2]!);
    for (let i = 0; i < 3; i++) {
      nor.push(n[0]!, n[1]!, n[2]!);
      col.push(k[0]!, k[1]!, k[2]!);
    }
  };
  const prism = (p: P[], lo: number, hi: number, k: readonly number[], top: readonly number[]): void => {
    for (let i = 1; i + 1 < p.length; i++) tri([p[0]![0], hi, p[0]![1]], [p[i]![0], hi, p[i]![1]], [p[i + 1]![0], hi, p[i + 1]![1]], [0, 1, 0], top);
    if (hi - lo < 0.3) return;
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length]!;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 0.05) return;
      const n = [(b[1] - a[1]) / l, 0, -(b[0] - a[0]) / l];
      tri([a[0], lo, a[1]], [b[0], lo, b[1]], [b[0], hi, b[1]], n, k);
      tri([a[0], lo, a[1]], [b[0], hi, b[1]], [a[0], hi, a[1]], n, k);
    });
  };
  for (const s of c.streets) {
    const l = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) || 1;
    const [dx, dy] = [(s.b[0] - s.a[0]) / l, (s.b[1] - s.a[1]) / l];
    const h = s.wide / 2;
    const y = 0.12 - s.level * 0.008;
    const k = [0.3, 0.31, 0.34];
    prism([[s.a[0] - dy * h, s.a[1] + dx * h], [s.a[0] + dy * h, s.a[1] - dx * h], [s.b[0] + dy * h, s.b[1] - dx * h], [s.b[0] - dy * h, s.b[1] + dx * h]], 0, y, k, k);
  }
  // Pieces still to be cut, each level in its own colour.
  for (const q of c.queue) {
    const t = q.level / 9;
    prism(q.shape, 0, 1.2, [0.5, 0.5, 0.5], q.block ? [0.72, 0.62, 0.45] : [0.42 + 0.3 * t, 0.6 - 0.1 * t, 0.46]);
  }
  const rand = random(5);
  for (const v of c.lots) {
    if (v.use === "park" || v.use === "square") {
      prism(v.shape, 0, 0.35, [0.3, 0.45, 0.25], v.use === "park" ? [0.33, 0.5 + 0.08 * v.tone, 0.26] : [0.72, 0.68, 0.6]);
      if (v.use === "park" && windows) {
        // Trees, as little pyramids.
        const n = Math.min(40, area(v.shape) / 90);
        const m = v.shape.reduce((s, p) => [s[0] + p[0] / v.shape.length, s[1] + p[1] / v.shape.length], [0, 0]);
        for (let i = 0; i < n; i++) {
          const p = v.shape[Math.floor(rand() * v.shape.length)]!;
          const t = Math.sqrt(rand()) * 0.85;
          const [x, z, r] = [m[0]! + (p[0] - m[0]!) * t, m[1]! + (p[1] - m[1]!) * t, 2 + 1.6 * rand()];
          const k = [0.2 + 0.08 * rand(), 0.4 + 0.1 * rand(), 0.18];
          for (let q = 0; q < 5; q++) {
            const [a, b] = [(q / 5) * 6.283, ((q + 1) / 5) * 6.283];
            tri([x + r * Math.cos(a), 1.2, z + r * Math.sin(a)], [x + r * Math.cos(b), 1.2, z + r * Math.sin(b)], [x, 1.2 + r * 2.4, z], norm([Math.cos((a + b) / 2), 0.5, Math.sin((a + b) / 2)]), k);
          }
        }
      }
      continue;
    }
    const list = v.use === "office" ? OFFICE : HOUSE;
    const k = list[Math.floor(v.tone * list.length)]!.map((q) => q * (0.9 + 0.2 * ((v.tone * 37) % 1)));
    const f = v.use === "office" ? 3.8 : 3.1;
    const h = v.floors * f + 1;
    prism(v.shape, 0, h, k, v.use === "office" ? [0.6, 0.62, 0.64] : v.tone > 0.5 ? [0.6, 0.36, 0.28] : [0.46, 0.46, 0.48]);
    if (!windows) continue;
    const glass = v.use === "office" ? [0.2, 0.3, 0.4] : [0.26, 0.28, 0.32];
    v.shape.forEach((a, i) => {
      const b = v.shape[(i + 1) % v.shape.length]!;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 4) return;
      const n = [(b[1] - a[1]) / l, 0, -(b[0] - a[0]) / l];
      const out = 0.12;
      const [e, w] = [0.9 / l, 1 - 0.9 / l];
      const at = (t: number, y: number): number[] => [a[0] + (b[0] - a[0]) * t + n[0]! * out, y, a[1] + (b[1] - a[1]) * t + n[2]! * out];
      for (let q = 0; q < v.floors; q++) {
        const [lo, hi] = [q * f + 1.2, q * f + f - 0.35];
        tri(at(e, lo), at(w, lo), at(w, hi), n, glass);
        tri(at(e, lo), at(w, hi), at(e, hi), n, glass);
      }
    });
  }
  return { positions: Float32Array.from(pos), normals: Float32Array.from(nor), colours: Float32Array.from(col) };
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const plan: Plan = {
    block: num(params, "block", 7000),
    stray: num(params, "stray", 0.4),
    layout: String(params.layout) as Plan["layout"],
    tall: num(params, "tall", 40),
    falloff: num(params, "falloff", 130),
    parks: num(params, "parks", 6) / 100,
  };
  const key = JSON.stringify([plan, params.seed, again]);
  if (key !== made) {
    made = key;
    city = new City(600, plan, Math.round(num(params, "seed", 1)) + again);
    built = -1;
    owed = took = 0;
  }
  if (!city.done) {
    // First cuts slowly, so that each can be seen; then quicker and quicker.
    owed += Math.min(lab.delta, 0.05) * num(params, "speed", 1) * (6 + city.lots.length * 3 + city.streets.length * 1.5);
    const until = performance.now() + 12;
    while (owed >= 1 && !city.done && performance.now() < until) {
      owed--;
      const from = performance.now();
      city.step();
      took += performance.now() - from;
    }
    owed = Math.min(owed, 3);
  }
  const state = city.lots.length * 100000 + city.queue.length * 10 + (city.done ? 1 : 0);
  if (state !== built) {
    built = state;
    view.mesh("city", model(city, city.done));
  }
  if (params.turn !== false) view.camera.yaw += lab.delta * 4;
  view.begin(lab);
  view.floor(-0.3, [0.45, 0.5, 0.4]);
  view.draw("city", { gloss: 0.12 });
  view.end(lab);
  view.overlay(lab, (ctx) => {
    const ui = new Ui(ctx, lab);
    const houses = city.lots.filter((v) => v.floors > 0);
    ui.panel(10, 10, 216, "A City by Cutting", city.done ? `built, all in ${took.toFixed(0)} ms` : `cutting, level ${city.deepest}`, [
      ["streets", `${city.streets.length}`],
      ["pieces still to cut", `${city.queue.length}`],
      ["buildings", houses.length.toLocaleString("en-GB")],
      ["highest", `${Math.max(0, ...houses.map((v) => v.floors))} floors`],
      ["floor space", `${(houses.reduce((s, v) => s + area(v.shape) * v.floors, 0) / 1e6).toFixed(2)} km²`],
    ]);
    ui.box(0, ui.h - 20, ui.w, 20, "rgba(16, 19, 27, 0.72)", 0);
    ui.hint("drag to look round · scroll to go nearer · R: another city");
  });
}
export function pointer(event: LabPointerEvent): void {
  view?.pointer(event);
}
export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") again++;
}
