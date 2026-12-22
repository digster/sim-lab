/// <reference path="../../../sdk/web/simlab.d.ts" />
// Optimal Velocity: sixty cars that each look at the gap ahead and drift
// towards the speed that suits it. In the lower chart every car is a dot, gap
// against speed: smooth traffic is one dot, a jam is a loop that all of them
// go round.

import { C, clamp, num, type Params, Ui } from "../shared/kit.ts";
import { drawCar, drawRing, History, layout, paint, whereOn } from "../shared/road.ts";
import { breaks, Line, slope, suits, TASTE, type Taste } from "./bando.ts";

const DT = 0.05;
const SPAN = 240;
let line: Line;
let made = "";
let past: History;
let due = 0;
let behind = 0;
let held: number | null = null;
let taste: Taste = TASTE;

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const count = Math.round(num(params, "cars", 60));
  const length = num(params, "length", 1500);
  const kappa = num(params, "kappa", 1.7);
  const key = JSON.stringify([count, length, params.top]);
  if (key !== made) {
    made = key;
    taste = { ...TASTE, top: num(params, "top", 108) / 3.6 };
    line = new Line(count, length, kappa, taste);
    past = new History();
  }
  line.kappa = kappa; // turned while it runs, to watch a jam melt or form
  behind += Math.min(lab.delta, 0.05) * num(params, "quick", 6);
  const every = SPAN / past.w;
  while (behind > DT) {
    behind -= DT;
    if (held !== null) line.brake[held] = 0.2;
    line.step(DT);
    due += DT;
    if (due >= every) {
      past.advance(1);
      for (let i = 0; i < count; i++) {
        const to = (((line.x[i]! / length) % 1) + 1) % 1;
        const from = to - (line.v[i]! * due) / length;
        past.path(1, from < 0 ? from + 1 : from, from < 0 ? to + 1 : to, paint(line.v[i]! / taste.top), 1.5);
      }
      due = 0;
    }
  }

  const ui = Ui.begin(lab);
  const at = layout(ui);
  drawRing(ui, at.ring, 15);
  const metre = (at.ring.r * 2 * Math.PI) / length;
  for (let i = 0; i < count; i++) drawCar(ui, at.ring, line.x[i]! / length, clamp(4.5 * metre, 5, 14), 7, paint(line.v[i]! / taste.top));
  const h = length / count;
  const range = breaks(taste, kappa);
  const bad = range !== null && h > range[0] && h < range[1];
  let touching = 0;
  for (let i = 0; i < count; i++) if (line.headway(i) < 4.5) touching++;
  const deep = line.spread();
  ui.panel(at.ring.x - at.inside / 2, at.ring.y - 60, at.inside, "Optimal Velocity", bad ? "slow to answer: even flow breaks up" : "quick enough: even flow lasts", [
    ["briskness κ", `${kappa.toFixed(2)} /s`],
    ["needed to stay even", `${(2 * slope(taste, h)).toFixed(2)} /s`],
    ["speeds differ by", `±${(deep * 3.6).toFixed(deep < 1 ? 1 : 0)} km/h`],
    touching ? ["cars that would have hit", `${touching}`, C.red] : ["average speed", `${(line.mean() * 3.6).toFixed(0)} km/h`],
  ]);
  past.draw(ui, at.right, 10, at.width, at.top, "Every car's path", `${SPAN / 60} minutes ago`);

  const most = 60;
  const hs = Array.from({ length: 80 }, (_, i) => (i * most) / 79);
  ui.chart(at.right, at.under, at.width, at.low, {
    title: "Speed (km/h) against distance to the next car",
    series: [
      { name: "what suits them", colour: C.aqua, x: hs, y: hs.map((q) => suits(taste, q) * 3.6) },
      ...(range ? [{ name: "breaks up", colour: C.red, x: hs.filter((q) => q > range[0] && q < range[1]), y: hs.filter((q) => q > range[0] && q < range[1]).map((q) => suits(taste, q) * 3.6) }] : []),
      { name: "the cars", colour: C.warning, x: Array.from({ length: count }, (_, i) => line.headway(i)), y: Array.from(line.v, (v) => v * 3.6), dots: true },
    ],
    x: { min: 0, max: most },
    y: { min: 0, max: taste.top * 3.6 * 1.05 },
    unit: "m",
  });
  ui.hint("press on a car to hold its brake · B: someone brakes · R: again");
}

export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (!line || event.kind === "wheel" || event.kind === "move") return;
  held = null;
  if (event.kind !== "down") return;
  const u = lab.pixelRatio;
  const share = whereOn(layout(new Ui(null as unknown as OffscreenCanvasRenderingContext2D, lab)).ring, event.x / u, event.y / u);
  if (share === null) return;
  let far = Infinity;
  for (let i = 0; i < line.count; i++) {
    const s = line.x[i]! / line.length;
    let d = Math.abs(s - Math.floor(s) - share);
    d = Math.min(d, 1 - d);
    if (d < far) [held, far] = [i, d];
  }
}
export function key(event: LabKeyEvent, _lab: Lab): void {
  if (event.kind !== "down") return;
  if (event.code === "KeyR") made = "";
  if (event.code === "KeyB" && line) line.brake[Math.floor(line.count / 2)] = 2;
}
