/// <reference path="../../../sdk/web/simlab.d.ts" />
// Reaching for Light: trees that find out for themselves where to grow, year
// by year, in each other's shade. Saw a branch off and see what they do.

import { C, clamp, css, num, type Params, ramp, SERIES, Ui } from "../shared/kit.ts";
import { BARK, type Colour, daylight, footer, Plants, stand, TWIG } from "../shared/stage.ts";
import { frame, type V3, type View3 } from "../shared/view3.ts";
import { Garden, HABITS, type Habit } from "./trees.ts";

let view: View3;
const plants = new Plants();
let garden: Garden;
let made = "";
let built = "";
let age = 0;
let zoomed = 1;
let again = 0;
const past = { t: [] as number[], tall: [] as number[][] };

export function setup(lab: Lab): void {
  view = daylight(lab, 8);
}
function plant(params: Params): void {
  const n = Math.round(num(params, "trees", 1));
  const gap = num(params, "gap", 1.6);
  const wall = params.wall === true;
  const places = Array.from({ length: n }, (_, i): [number, number] => [(i - (n - 1) / 2) * gap + (wall ? 0.35 : 0), n > 3 ? (i % 2) * 0.7 - 0.35 : 0]);
  garden = new Garden(places, HABITS[String(params.habit)] ?? Object.values(HABITS)[0]!, 1 + again);
  if (wall) garden.walls.push({ x0: places[0]![0] - 1, x1: places[0]![0] - 0.75, y1: 2.6, z0: -1.8, z1: 1.8 });
  age = 0;
  past.t = [];
  past.tall = places.map(() => []);
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const key = JSON.stringify([params.habit, params.trees, params.gap, params.wall, again]);
  if (key !== made) {
    made = key;
    plant(params);
  }
  const kind = HABITS[String(params.habit)] ?? Object.values(HABITS)[0]!;
  const habit: Habit = { ...kind, main: clamp(kind.main + num(params, "main", 0), 0.3, 0.8), light: num(params, "light", 1) * kind.light, up: kind.up + num(params, "up", 0) };
  garden.habit = habit;
  const last = num(params, "years", 24);
  age = Math.min(last, age + lab.delta * num(params, "speed", 1.2));
  while (garden.year < Math.ceil(age)) {
    garden.grow();
    past.t.push(garden.year);
    garden.roots.forEach((_, i) => past.tall[i]!.push(garden.height(i)));
  }
  const part = clamp(age - (garden.year - 1), 0, 1);
  const show = String(params.show);
  const shape = JSON.stringify([key, garden.year, garden.nodes.length, garden.dropped, part.toFixed(2), show, params.leaves]);
  if (shape !== built) {
    built = shape;
    plants.clear();
    const r = garden.thickness(0.006, 2.1);
    const { nodes } = garden;
    for (let i = 1; i < nodes.length; i++) {
      const n = nodes[i]!;
      if (n.gone || n.parent < 0) continue;
      const p = nodes[n.parent]!;
      const young = n.year === garden.year;
      const s = young ? part : 1;
      const [x, y, z] = [p.x + (n.x - p.x) * s, p.y + (n.y - p.y) * s, p.z + (n.z - p.z) * s];
      // A shoot grows only once the one it stands on has.
      if (young && p.year === garden.year && part < 0.5) continue;
      const t = clamp(r[i]! / 0.02, 0, 1);
      const c: Colour = show === "Whose is whose" ? OWN[n.tree % OWN.length]! : show === "Sap" ? of(clamp(n.v / 5, 0, 1)) : [TWIG[0] + (BARK[0] - TWIG[0]) * t, TWIG[1] + (BARK[1] - TWIG[1]) * t, TWIG[2] + (BARK[2] - TWIG[2]) * t];
      plants.rod(p.x, p.y, p.z, x, y, z, r[i]! * (0.4 + 0.6 * s), c);
      if (params.leaves === false || show === "Sap" || garden.year - n.year > 2) continue;
      const l = garden.light(n.x, n.y, n.z);
      for (let k = 0; k < 3; k++) {
        const a = i * 2.4 + k * 2.09;
        const q = 0.75 + 0.5 * (((i * 7919 + k * 131) % 101) / 101);
        const g: Colour = show === "Light" ? of(l) : show === "Whose is whose" ? (OWN[n.tree % OWN.length]!.map((v) => v * q) as unknown as Colour) : [0.24 * q, 0.46 * q, 0.15 * q];
        plants.leaf([x, y, z], [n.d[0] * 0.5 + Math.cos(a), n.d[1] * 0.5 + 0.25, n.d[2] * 0.5 + Math.sin(a)], [0.1, 1, 0.1], 0.17 * (0.3 + 0.7 * s), g);
      }
    }
  }
  if (params.turn !== false) view.camera.yaw += lab.delta * 7;
  stand(view, plants, 1 - Math.exp(-lab.delta * 2.5), zoomed, 0.02);
  view.begin(lab);
  view.floor(0, [0.4, 0.42, 0.34]);
  plants.draw(view);
  for (const w of garden.walls) {
    if (!wallMade) {
      wallMade = true;
      view.mesh("wall", box());
    }
    view.draw("wall", { tint: [0.66, 0.6, 0.55] }, frame([w.x1 - w.x0, 0, 0], [0, w.y1, 0], [0, 0, w.z1 - w.z0], [w.x0, 0, w.z0]));
  }
  view.end(lab);

  view.overlay(lab, (ctx) => {
    const ui = new Ui(ctx, lab);
    const q = garden.roots.map((r) => garden.nodes[r]!.q);
    ui.panel(10, 10, 226, "Reaching for Light", `year ${garden.year} of ${last}`, [
      ["wood living", garden.living().toLocaleString("en-GB")],
      ["wood dropped or sawn", garden.dropped.toLocaleString("en-GB")],
      ["light gathered", q.reduce((a, b) => a + b, 0).toFixed(0)],
      ["for each piece of wood", (q.reduce((a, b) => a + b, 0) / Math.max(1, garden.living())).toFixed(2)],
    ]);
    const w = Math.min(210, ui.w * 0.33);
    ui.chart(ui.w - w - 10, 10, w, 112, {
      title: garden.roots.length > 1 ? "Height of each (m)" : "Height (m)",
      series: past.tall.map((y, i) => ({ name: garden.roots.length > 1 ? `${i + 1}` : "", colour: garden.roots.length > 1 ? SERIES[i % SERIES.length]! : C.green, x: past.t, y })),
      x: { min: 0, max: last },
      y: { min: 0, max: Math.max(2, ...past.tall.flat()) * 1.1 },
      unit: "years",
    });
    if (show === "Light" || show === "Sap") ui.legend(12, ui.h - 38, [[show === "Light" ? "dark" : "little", css(ramp(0.1))], [show === "Light" ? "half light" : "some", css(ramp(0.55))], [show === "Light" ? "full light" : "much", css(ramp(1))]]);
    footer(ui, "Shift-click a branch to saw it off · drag to look round · R: plant again");
  });
}
let wallMade = false;
const box = (): { positions: number[]; normals: number[] } => {
  const positions: number[] = [];
  const normals: number[] = [];
  for (let a = 0; a < 3; a++) {
    for (const s of [0, 1]) {
      const [u, v] = [(a + 1) % 3, (a + 2) % 3];
      for (const [p, q] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] as const) {
        const c = [0, 0, 0];
        c[a] = s;
        c[u] = p;
        c[v] = q;
        positions.push(...c);
        const n = [0, 0, 0];
        n[a] = s ? 1 : -1;
        normals.push(...n);
      }
    }
  }
  return { positions, normals };
};
const OWN: Colour[] = SERIES.map((h) => [1, 3, 5].map((k) => Number.parseInt(h.slice(k, k + 2), 16) / 255) as unknown as Colour);
const of = (t: number): Colour => ramp(0.1 + 0.9 * t).map((v) => v / 255) as unknown as Colour;

export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (!view) return;
  if (event.kind === "wheel") {
    zoomed = Math.min(3, Math.max(0.2, zoomed * Math.exp((event.delta ?? 0) * 0.0012)));
    return;
  }
  if (event.kind === "down" && (lab.keys.has("ShiftLeft") || lab.keys.has("ShiftRight"))) {
    // The node nearest the ray, and not the foot of the trunk.
    const { from, dir } = view.ray(lab, event.x, event.y);
    let [best, far] = [-1, 0.12];
    garden.nodes.forEach((n, i) => {
      if (n.gone || n.parent < 0) return;
      const d: V3 = [n.x - from[0], n.y - from[1], n.z - from[2]];
      const t = d[0] * dir[0] + d[1] * dir[1] + d[2] * dir[2];
      const off = Math.hypot(d[0] - dir[0] * t, d[1] - dir[1] * t, d[2] - dir[2] * t) + t * 0.004;
      if (off < far) [best, far] = [i, off];
    });
    if (best > 0) garden.saw(best);
    return;
  }
  view.pointer(event);
}
export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") again++;
}
