/// <reference path="../../../sdk/web/simlab.d.ts" />
// A Town Grows: homes, business and roads on a grid of plots, each year going
// to whoever can pay most, seen from the air.

import { C, clamp, num, type Params, random, Ui } from "../shared/kit.ts";
import { box, type V3, View3 } from "../shared/view3.ts";
import { EMPTY, HOME, N, PARK, type Policy, ROAD, Town, WATER, WORK } from "./town.ts";

let view: View3;
let town: Town;
let made = "";
let owed = 0;
let again = 0;
const boxes = new Float32Array(N * N * 3 * 16);
/** Heights as drawn, easing towards the real ones. */
const tall = new Float32Array(N * N);
const past = { t: [] as number[], pop: [] as number[], work: [] as number[], trip: [] as number[] };
/** Whether the brush is down. */
let painting = false;
const grain = ((): Float32Array => {
  const r = random(3);
  return Float32Array.from({ length: N * N }, () => r());
})();

export function setup(lab: Lab): void {
  view = new View3(lab, { target: [0, 0.5, 0], distance: 35, yaw: 35, pitch: 32, fov: 34 });
  view.reach = 26;
  view.skyLow = [0.16, 0.19, 0.25];
  view.skyHigh = [0.08, 0.1, 0.15];
  view.sun = [0.42, 0.72, 0.55];
  view.mesh("box", box([-0.5, 0, -0.5], [0.5, 1, 0.5]));
}
const policy = (p: Params): Policy => ({ demand: num(p, "demand", 10), distance: num(p, "distance", 10) / 100, green: num(p, "green", 1), limit: Math.round(num(p, "limit", 0)), quiet: num(p, "quiet", 1) });

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const key = JSON.stringify([params.water, again]);
  if (key !== made) {
    made = key;
    town = new Town(1 + again, params.water === true);
    tall.fill(0);
    past.t.length = past.pop.length = past.work.length = past.trip.length = 0;
    owed = 0;
  }
  if (lab.delta > 0 && town.year < 400) {
    owed += Math.min(lab.delta, 0.05) * num(params, "speed", 5);
    while (owed >= 1) {
      owed--;
      town.grow(policy(params));
      past.t.push(town.year);
      past.pop.push(town.population);
      past.work.push(town.work);
      past.trip.push(town.trip);
    }
  }
  const show = String(params.show);
  const ease = 1 - Math.exp(-lab.delta * 5);
  let n = 0;
  const put = (x: number, y: number, z: number, w: number, h: number, d: number, c: readonly number[]): void => {
    boxes.set([w, 0, 0, x, 0, h, 0, y, 0, 0, d, z, c[0]!, c[1]!, c[2]!, 1], n++ * 16);
  };
  const dear = Math.max(1, ...town.value);
  const busy = Math.max(60, ...town.cars);
  for (let i = 0; i < N * N; i++) {
    const [x, z] = [(i % N) - N / 2 + 0.5, Math.floor(i / N) - N / 2 + 0.5];
    const use = town.use[i]!;
    tall[i]! += (town.floors[i]! - tall[i]!) * ease;
    const h = tall[i]!;
    const g = grain[i]!;
    if (show === "Price of land" && use !== WATER && use !== ROAD) {
      const t = clamp(town.value[i]! / dear, 0, 1);
      put(x, 0, z, 0.94, 0.03 + 3.2 * t, 0.94, [0.25 + 0.7 * t, 0.3 + 0.35 * t * (1.4 - t), 0.5 - 0.35 * t]);
      continue;
    }
    if (use === WATER) put(x, 0, z, 1, 0.01, 1, [0.12, 0.3, 0.46]);
    else if (use === ROAD) {
      const t = Math.sqrt(town.cars[i]! / busy);
      put(x, 0, z, 1, 0.03, 1, show === "Traffic" ? [0.25 + 0.75 * t, 0.3 + 0.35 * Math.sin(t * 3.1), 0.32 - 0.2 * t] : [0.23 + 0.12 * t, 0.24 + 0.12 * t, 0.27 + 0.1 * t]);
    } else if (use === PARK) {
      put(x, 0, z, 1, 0.04, 1, [0.2, 0.42, 0.18]);
      put(x + 0.2, 0.04, z - 0.15, 0.24, 0.42, 0.24, [0.16, 0.38, 0.14]);
      put(x - 0.22, 0.04, z + 0.2, 0.2, 0.34, 0.2, [0.2, 0.44, 0.17]);
    } else if (use === EMPTY || h < 0.1) put(x, 0, z, 1, 0.015, 1, [0.27 + 0.04 * g, 0.33 + 0.05 * g, 0.2]);
    else {
      put(x, 0, z, 1, 0.02, 1, use === HOME ? [0.28, 0.34, 0.22] : [0.32, 0.33, 0.36]);
      // Homes are low and warm, business tall, slim and cool.
      const w = use === HOME ? 0.62 + 0.14 * g : 0.72;
      const c = use === HOME ? [0.86 - 0.12 * g, 0.62 + 0.1 * g, 0.42 + 0.12 * g] : [0.42 + 0.1 * g, 0.6 + 0.08 * g, 0.8 + 0.08 * g];
      const up = h * (use === HOME ? 0.24 : 0.3);
      const dim = show === "Traffic" ? 0.45 : 1;
      put(x, 0.02, z, w, up, w, c.map((v) => v * dim));
      if (use === WORK && h > 6) put(x, up, z, w * 0.62, up * 0.22, w * 0.62, c.map((v) => v * 0.9 * dim));
    }
  }
  view.begin(lab);
  view.floor(-0.02, [0.16, 0.18, 0.17]);
  view.instances("box", boxes, n, { gloss: 0.18 });
  view.end(lab);

  view.overlay(lab, (ctx) => {
    const ui = new Ui(ctx, lab);
    const area = town.use.reduce((s, u) => s + (u !== EMPTY && u !== WATER ? 1 : 0), 0);
    ui.panel(10, 10, 214, "A Town Grows", `year ${town.year}`, [
      ["people", town.population.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ",")],
      ["jobs", town.work.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ",")],
      ["highest building", `${Math.max(...town.floors).toFixed(0)} floors`],
      ["people a plot", (town.population / Math.max(area, 1)).toFixed(1)],
      ["way to work", `${town.trip.toFixed(1)} plots`],
    ]);
    const w = Math.min(220, ui.w * 0.35);
    ui.chart(ui.w - w - 10, 10, w, 118, {
      title: "People and jobs",
      series: [{ name: "people", colour: C.orange, x: past.t, y: past.pop }, { name: "jobs", colour: C.blue, x: past.t, y: past.work }],
      x: { min: 0, max: Math.max(50, town.year) },
      y: { min: 0, max: Math.max(100, ...past.pop, ...past.work) * 1.1 },
      unit: "years",
    });
    ui.legend(12, ui.h - 36, [["homes", "#d9a56f"], ["business", "#7aa6d6"], ["park", "#336b2e"], ["road", "#50545e"]]);
    ui.hint("Shift-click: use the brush on a plot · drag to look round · R: another town");
  });
}
export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (!view) return;
  const shift = lab.keys.has("ShiftLeft") || lab.keys.has("ShiftRight");
  if (event.kind === "up" || event.kind === "leave") painting = false;
  if ((event.kind === "down" && shift) || (event.kind === "move" && painting)) {
    const { from, dir } = view.ray(lab, event.x, event.y);
    const t = -from[1] / dir[1];
    const p: V3 = [from[0] + dir[0] * t, 0, from[2] + dir[2] * t];
    const [x, z] = [Math.floor(p[0] + N / 2), Math.floor(p[2] + N / 2)];
    if (t < 0 || x < 0 || z < 0 || x >= N || z >= N) return;
    const i = z * N + x;
    const brush = String(lab.params.brush);
    const what = brush === "Park" ? PARK : brush === "Road" ? ROAD : brush === "Water" ? WATER : EMPTY;
    painting = true;
    town.use[i] = what;
    town.floors[i] = 0;
    return;
  }
  view.pointer(event);
}
export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") again++;
}
