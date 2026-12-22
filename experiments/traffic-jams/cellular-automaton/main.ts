/// <reference path="../../../sdk/web/simlab.d.ts" />
// Nagel-Schreckenberg: a road of cells and four rules, one of them that
// drivers now and then dawdle. While the ring turns, other roads are run
// unseen, a little each frame, to draw how flow depends on crowding.

import { C, num, type Params, Ui } from "../shared/kit.ts";
import { drawCar, drawRing, History, layout, paint, whereOn } from "../shared/road.ts";
import { CELL, Cells } from "./cells.ts";

let cells: Cells;
let made = "";
let past: History;
let due = 0;
let before = new Int32Array(0);
/** Average flow over the last while. */
let flow = 0;
let held: number | null = null;

/** The survey: roads of 600 cells at forty crowdings, each settled and then measured. */
const LEVELS = Array.from({ length: 40 }, (_, i) => 0.02 + (i / 39) ** 1.5 * 0.88);
let survey: { road: Cells | null; level: number; step: number; sum: number };
const found = { x: [] as number[], y: [] as number[] };
/** The same, begun from one great jam: where the two differ, the road has two minds. */
const jammed = { x: [] as number[], y: [] as number[] };
const SETTLE = 900;
const MEASURE = 500;

function look(params: Params, steps: number): void {
  for (let n = 0; n < steps && survey.level < LEVELS.length * 2; n++) {
    if (!survey.road) {
      const level = LEVELS[survey.level % LEVELS.length]!;
      const road = new Cells(600, Math.max(1, Math.round(600 * level)), Math.round(num(params, "top", 5)), num(params, "dawdle", 0.2), num(params, "sluggish", 0.5), 11 + survey.level);
      if (survey.level >= LEVELS.length) {
        road.at.forEach((_, i) => (road.at[i] = i));
        road.v.fill(0);
      }
      survey = { ...survey, road, step: 0, sum: 0 };
    }
    survey.road!.step();
    survey.step++;
    if (survey.step > SETTLE) survey.sum += survey.road!.flow();
    if (survey.step >= SETTLE + MEASURE) {
      const into = survey.level < LEVELS.length ? found : jammed;
      into.x.push((survey.road!.count / 600 / CELL) * 1000);
      into.y.push(survey.sum / MEASURE);
      survey = { road: null, level: survey.level + 1, step: 0, sum: 0 };
    }
  }
}

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const length = Math.round(num(params, "length", 200));
  const count = Math.round((num(params, "crowd", 20) / 100) * length);
  const key = JSON.stringify([count, length, params.top, params.dawdle, params.sluggish]);
  if (key !== made) {
    made = key;
    cells = new Cells(length, count, Math.round(num(params, "top", 5)), num(params, "dawdle", 0.2), num(params, "sluggish", 0.5));
    past = new History();
    before = cells.at.slice();
    flow = cells.flow();
    due = 0;
    survey = { road: null, level: 0, step: 0, sum: 0 };
    found.x.length = found.y.length = jammed.x.length = jammed.y.length = 0;
  }
  const rate = num(params, "quick", 12);
  if (lab.delta > 0) {
    due += Math.min(lab.delta, 0.05) * rate;
    while (due >= 1) {
      due -= 1;
      if (held !== null) cells.brake[held] = 1;
      before = cells.at.slice();
      cells.step();
      flow += (cells.flow() - flow) / 60;
      past.advance(2);
      for (let i = 0; i < cells.count; i++) past.cell(2, cells.at[i]! / length, 1 / length, paint(cells.v[i]! / cells.top));
    }
    look(params, 60);
  }

  const ui = Ui.begin(lab);
  const at = layout(ui);
  drawRing(ui, at.ring, 15);
  const cell = (at.ring.r * 2 * Math.PI) / length;
  // Between two steps the cars are drawn on their way.
  for (let i = 0; i < cells.count; i++) {
    const go = (cells.at[i]! - before[i]! + length) % length;
    drawCar(ui, at.ring, (before[i]! + go * due + 0.5) / length, Math.max(2.5, cell * 0.72), 7, paint(cells.v[i]! / cells.top));
  }
  const still = cells.v.filter((v) => v === 0).length;
  ui.panel(at.ring.x - at.inside / 2, at.ring.y - 60, at.inside, "Nagel-Schreckenberg", `${cells.count} cars in ${length} cells of 7.5 m`, [
    ["average speed", `${(cells.mean() * CELL * 3.6).toFixed(0)} km/h`],
    ["standing", `${still}`],
    ["cars past a point", `${flow.toFixed(0)} an hour`],
    ["time", `${Math.floor(cells.time / 60)}:${String(cells.time % 60).padStart(2, "0")}`],
  ]);
  past.draw(ui, at.right, 10, at.width, at.top, "The road, a column a step", `${(past.w / 2 / 60).toFixed(1)} minutes ago`);
  ui.chart(at.right, at.under, at.width, at.low, {
    title: survey.level < LEVELS.length * 2 ? "Cars an hour, by crowding (measuring…)" : "Cars an hour, by crowding",
    series: [
      { name: "from even flow", colour: C.aqua, x: found.x, y: found.y },
      { name: "from a jam", colour: C.orange, x: jammed.x, y: jammed.y },
      { name: "now", colour: C.warning, x: [(cells.count / length / CELL) * 1000], y: [flow], dots: true },
    ],
    x: { min: 0, max: 125 },
    y: { min: 0, max: Math.max(1000, ...found.y, flow) * 1.12 },
    unit: "cars/km",
  });
  ui.hint("press on a car to hold it · B: someone brakes · R: again");
}

export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (!cells || event.kind === "wheel" || event.kind === "move") return;
  held = null;
  if (event.kind !== "down") return;
  const u = lab.pixelRatio;
  const share = whereOn(layout(new Ui(null as unknown as OffscreenCanvasRenderingContext2D, lab)).ring, event.x / u, event.y / u);
  if (share === null) return;
  let far = Infinity;
  for (let i = 0; i < cells.count; i++) {
    let d = Math.abs((cells.at[i]! + 0.5) / cells.length - share);
    d = Math.min(d, 1 - d);
    if (d < far) [held, far] = [i, d];
  }
}
export function key(event: LabKeyEvent, _lab: Lab): void {
  if (event.kind !== "down") return;
  if (event.code === "KeyR") made = "";
  if (event.code === "KeyB" && cells) cells.brake[Math.floor(cells.count / 2)] = 6;
}
