/// <reference path="../../../sdk/web/simlab.d.ts" />
// Forest: sixty-four metres square of it, over centuries. Birch comes first,
// beech last, and every gap starts it over.

import { C, num, type Params, Ui } from "../shared/kit.ts";
import { daylight, footer } from "../shared/stage.ts";
import { type V3, type View3 } from "../shared/view3.ts";
import { crown, height, SIZE, SPECIES, Stand } from "./stand.ts";

let view: View3;
let stand: Stand;
let made = "";
let owed = 0;
let again = 0;
let rods = new Float32Array(16 * 4096);
let balls = new Float32Array(16 * 4096);
const past = { t: [] as number[], basal: SPECIES.map(() => [] as number[]) };
const thin = { x: [] as number[], y: [] as number[] };

export function setup(lab: Lab): void {
  view = daylight(lab, 105);
  Object.assign(view.camera, { target: [0, 8, 0], yaw: 35, pitch: 24, fov: 36 });
  view.reach = 60;
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const how = String(params.start);
  const key = JSON.stringify([how, again]);
  if (key !== made) {
    made = key;
    stand = new Stand(1 + again);
    if (how.startsWith("Planted")) {
      stand.plant(how.includes("beech") ? 2 : 1, 2000, true);
      stand.seeding = false;
    }
    past.t.length = thin.x.length = thin.y.length = 0;
    for (const b of past.basal) b.length = 0;
    owed = 0;
  }
  stand.storms = num(params, "storms", 0);
  if (lab.delta > 0 && stand.year < 1500) {
    owed += Math.min(lab.delta, 0.05) * num(params, "speed", 6);
    const until = performance.now() + 22;
    while (owed >= 1 && performance.now() < until) {
      owed--;
      stand.grow();
      past.t.push(stand.year);
      SPECIES.forEach((_, k) => past.basal[k]!.push(stand.basal(k)));
      const c = stand.crowd();
      if (c.stems > 0) {
        thin.x.push(c.stems);
        thin.y.push(c.mass);
      }
    }
    owed = Math.min(owed, 2);
  }
  const n = stand.trees.length;
  if (rods.length < n * 16) {
    rods = new Float32Array(n * 32);
    balls = new Float32Array(n * 32);
  }
  stand.trees.forEach((t, i) => {
    const s = SPECIES[t.kind]!;
    const h = height(t) * Math.min(1, 0.15 + t.d / 3);
    const r = crown(t);
    const [x, z] = [t.x - SIZE / 2, t.z - SIZE / 2];
    const w = Math.max(t.d / 200, 0.03);
    rods.set([w, 0, 0, x, 0, h * 0.8, 0, 0, 0, 0, w, z, ...(t.kind === 0 ? [0.8, 0.79, 0.75] : [0.34, 0.26, 0.2]), 1], i * 16);
    // Crowns: long and narrow for pine, broad for the others; paler the more light they stand in.
    const deep = h * (s.pointed ? 0.33 : 0.3);
    const q = (0.6 + 0.4 * t.light) * (0.9 + (0.2 * ((i * 7919) % 97)) / 97);
    balls.set([r, 0, 0, x, 0, deep, 0, h - deep * 0.95, 0, 0, r, z, s.colour[0] * q, s.colour[1] * q, s.colour[2] * q, 1], i * 16);
  });
  view.begin(lab);
  view.floor(0, [0.36, 0.34, 0.26]);
  view.instances("rod", rods, n, { gloss: 0 });
  view.instances("ball", balls, n, { gloss: 0.02 });
  view.end(lab);

  view.overlay(lab, (ctx) => {
    const ui = new Ui(ctx, lab);
    const c = stand.crowd();
    ui.panel(10, 10, 214, "Forest", `year ${stand.year}, ${SIZE} m square`, [
      ["trees", n.toLocaleString("en-GB")],
      ["tallest", `${Math.max(0, ...stand.trees.map(height)).toFixed(0)} m`],
      ["wood", `${((c.mass * c.stems) / 1000).toFixed(0)} t to the hectare`],
      ["oldest", `${Math.max(0, ...stand.trees.map((t) => t.age))} years`],
    ]);
    const w = Math.min(236, ui.w * 0.37);
    ui.chart(ui.w - w - 10, 10, w, 128, {
      title: "Stems' cross-section (m² to the hectare)",
      series: SPECIES.map((s, k) => ({ name: s.name, colour: SHOW[k]!, x: past.t, y: past.basal[k]! })),
      x: { min: 0, max: Math.max(200, stand.year) },
      y: { min: 0, max: Math.max(20, ...past.basal.flat()) * 1.1 },
      unit: "years",
    });
    if (!stand.seeding) {
      // Yoda's law: on scales of tens, thinning stands run down a line three down for two along.
      const at = Math.max(...thin.x.map((x, i) => thin.y[i]! * x ** 1.5));
      const line = [200, 6000];
      ui.chart(ui.w - w - 10, 146, w, 140, {
        title: "Average tree (kg) against stems a hectare",
        series: [
          { name: "slope −3/2", colour: C.dim, x: line, y: line.map((x) => (at * 0.9) / x ** 1.5), width: 1 },
          { name: "this stand", colour: C.orange, x: thin.x, y: thin.y },
        ],
        x: { min: 200, max: 6000, log: true },
        y: { min: 0.5, max: 5000, log: true },
      });
    }
    footer(ui, "Shift-click to fell a gap · drag to look round · scroll to go nearer · R: again");
  });
}
const SHOW = [C.yellow, C.aqua, C.green];
export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (!view) return;
  if (event.kind === "down" && (lab.keys.has("ShiftLeft") || lab.keys.has("ShiftRight"))) {
    const { from, dir } = view.ray(lab, event.x, event.y);
    const t = -from[1] / dir[1];
    const p: V3 = [from[0] + dir[0] * t, 0, from[2] + dir[2] * t];
    if (t > 0 && Math.abs(p[0]) < SIZE / 2 && Math.abs(p[2]) < SIZE / 2) stand.fell(p[0] + SIZE / 2, p[2] + SIZE / 2, num(lab.params as Params, "gap", 9));
    return;
  }
  view.pointer(event);
}
export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") again++;
}
