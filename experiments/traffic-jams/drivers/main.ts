/// <reference path="../../../sdk/web/simlab.d.ts" />
// Drivers and Cruise Control: twenty-two cars go round and round, as in
// Sugiyama's experiment of 2008. Nothing is in their way, and still a jam
// forms and drifts backwards. Give some of them cruise control, or one of
// them patience, and see what becomes of it.

import { C, num, type Params, short, Ui } from "../shared/kit.ts";
import { calm, drawCar, drawRing, History, layout, paint, whereOn } from "../shared/road.ts";
import { CAR, content, CRUISE, drive, HUMAN, kinds, RingRoad, type Style } from "./idm.ts";

const DT = 0.05;
const SPAN = 180;
let road: RingRoad;
let made = "";
let past: History;
let due = 0;
let behind = 0;
let held: number | null = null;
let smooth = { flow: 0, speed: 0, burn: 0 };
let mark = { driven: 0, energy: 0, time: 0 };
const curve = { even: { x: [] as number[], y: [] as number[] }, breaks: { x: [] as number[], y: [] as number[] } };

function make(params: Params): void {
  const count = Math.round(num(params, "cars", 22));
  const length = Math.max(num(params, "length", 230), count * (CAR + 0.8));
  const v0 = num(params, "limit", 40) / 3.6;
  const human: Style = { ...HUMAN, v0, T: num(params, "gap", 0.9), a: num(params, "brisk", 0.75) };
  const cruise: Style = { ...CRUISE, v0 };
  const share = Math.round((num(params, "cruise", 0) / 100) * count);
  road = new RingRoad(length, count, kinds(count, share, params.steady === true), human, cruise, num(params, "careless", 0.15));
  past = new History();
  smooth = { flow: road.mean() * (count / length) * 3600, speed: road.mean() * 3.6, burn: 0 };
  mark = { driven: 0, energy: 0, time: 0 };
  // What people would do if they could keep even: cars past a place in an hour, by how full the road is.
  for (const k of ["even", "breaks"] as const) curve[k].x.length = curve[k].y.length = 0;
  let was: boolean | null = null;
  for (let k = 0; k <= 150; k++) {
    const dense = 4 + k * 1.15; // cars a kilometre
    const gap = 1000 / dense - CAR;
    if (gap < 0.5) break;
    const v = content(human, gap);
    const ok = calm((g, o, w) => drive(human, g, o, w), gap, v) > 0;
    const into = ok ? curve.even : curve.breaks;
    if (was !== null && was !== ok) {
      // Joins the two lines, and a gap in each where the other runs.
      const other = ok ? curve.breaks : curve.even;
      other.x.push(dense, Number.NaN);
      other.y.push(v * dense * 3.6, Number.NaN);
    }
    was = ok;
    into.x.push(dense);
    into.y.push(v * dense * 3.6);
  }
}

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const key = JSON.stringify([params.cars, params.length, params.limit, params.gap, params.brisk, params.cruise, params.steady, params.careless]);
  if (key !== made) {
    made = key;
    make(params);
  }
  const quick = num(params, "quick", 4);
  behind += Math.min(lab.delta, 0.05) * quick;
  const every = SPAN / past.w;
  while (behind > DT) {
    behind -= DT;
    if (held !== null) road.brake[held] = 0.2;
    road.step(DT);
    due += DT;
    if (due >= every) {
      const by = 1;
      past.advance(by);
      for (let i = 0; i < road.count; i++) {
        const to = road.x[i]! / road.length;
        const from = to - (road.v[i]! * due) / road.length;
        past.path(by, from < 0 ? from + 1 : from, from < 0 ? to + 1 : to, paint(road.v[i]! / road.human.v0), road.count > 40 ? 1.4 : 2);
      }
      due = 0;
    }
    if (road.time - mark.time > 20) {
      smooth.burn = ((road.energy - mark.energy) / (road.driven - mark.driven || 1)) * 100;
      mark = { driven: road.driven, energy: road.energy, time: road.time };
    }
    const k = DT / 15;
    smooth.speed += (road.mean() * 3.6 - smooth.speed) * k;
    smooth.flow += (road.mean() * (road.count / road.length) * 3600 - smooth.flow) * k;
  }

  const ui = Ui.begin(lab);
  const at = layout(ui);
  drawRing(ui, at.ring);
  const metre = (at.ring.r * 2 * Math.PI) / road.length;
  for (let i = 0; i < road.count; i++) {
    const kind = road.kind[i]!;
    drawCar(ui, at.ring, (road.x[i]! - CAR / 2) / road.length, Math.max(5, CAR * metre), Math.min(10, Math.max(5, 2 * metre)), paint(road.v[i]! / road.human.v0), kind === "person" ? null : kind === "steady" ? "#ffffff" : C.violet, road.acc[i]! < -1.2);
  }
  const jam = road.v.filter((v) => v < 1).length;
  ui.panel(at.ring.x - at.inside / 2, at.ring.y - 62, at.inside, "Drivers", `${road.count} cars on ${road.length.toFixed(0)} m, ${clock(road.time)}`, [
    ["average speed", `${smooth.speed.toFixed(1)} km/h`],
    ["standing or crawling", `${jam}`],
    ["evenly spaced it would be", `${(content(road.human, road.length / road.count - CAR) * 3.6).toFixed(1)} km/h`],
    ["energy a kilometre", smooth.burn ? `${short(smooth.burn * 0.015)} MJ` : "…"],
  ]);
  if (road.kind.some((k) => k !== "person")) ui.legend(at.ring.x - at.inside / 2 + 4, at.ring.y + 52, [...(road.kind.includes("cruise") ? ([["cruise control", C.violet]] as [string, string][]) : []), ...(road.kind[0] === "steady" ? ([["the steady one", "#ffffff"]] as [string, string][]) : [])]);
  past.draw(ui, at.right, 10, at.width, at.top, "Every car's path", `${SPAN / 60} minutes ago`);
  const here = (road.count / road.length) * 1000;
  ui.chart(at.right, at.under, at.width, at.low, {
    title: "Cars past a point in an hour, by how full the road is",
    series: [
      { name: "even flow lasts", colour: C.aqua, x: curve.even.x, y: curve.even.y },
      { name: "breaks up", colour: C.red, x: curve.breaks.x, y: curve.breaks.y },
      { name: "now", colour: C.warning, x: [here], y: [smooth.flow], dots: true },
    ],
    x: { min: 0, max: 170 },
    y: { min: 0, max: Math.max(...curve.even.y.filter(Number.isFinite), ...curve.breaks.y.filter(Number.isFinite)) * 1.12 },
    unit: "cars/km",
  });
  ui.hint("press on a car to hold its brake · B: someone brakes · R: again");
}
const clock = (t: number): string => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (!road || event.kind === "wheel" || event.kind === "move") return;
  if (event.kind === "up" || event.kind === "leave") {
    held = null;
    return;
  }
  const u = lab.pixelRatio;
  const share = whereOn(layout(new Ui(null as unknown as OffscreenCanvasRenderingContext2D, lab)).ring, event.x / u, event.y / u);
  if (share === null) return;
  let far = Infinity;
  for (let i = 0; i < road.count; i++) {
    let d = Math.abs((road.x[i]! - CAR / 2) / road.length - share);
    d = Math.min(d, Math.abs(1 - d));
    if (d < far) [held, far] = [i, d];
  }
}
export function key(event: LabKeyEvent, _lab: Lab): void {
  if (event.kind !== "down") return;
  if (event.code === "KeyR") made = "";
  if (event.code === "KeyB" && road) road.brake[Math.floor(road.count / 2)] = 2;
}
