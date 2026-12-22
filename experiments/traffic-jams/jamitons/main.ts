/// <reference path="../../../sdk/web/simlab.d.ts" />
// Jamitons: traffic as a fluid. The ring is coloured by speed and drawn as
// wide as it is crowded. The lower chart plots every place on the road,
// crowding against flow: in a steady wave they all lie on one straight line,
// and its slope is the speed of the wave.

import { C, num, type Params, Ui } from "../shared/kit.ts";
import { History, layout, paint, whereOn } from "../shared/road.ts";
import { Gas, ROAD, type Road, steady, wanted } from "./gas.ts";

const SPAN = 300;
const N = 360;
let gas: Gas;
let made = "";
let past: History;
let due = 0;
let pressing: number | null = null;
let road: Road = ROAD;

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const length = num(params, "length", 2) * 1000;
  const crowd = num(params, "crowd", 55) / 100;
  const key = JSON.stringify([length, crowd, params.tau, params.stiff]);
  if (key !== made) {
    made = key;
    road = { ...ROAD, tau: num(params, "tau", 6), stiff: num(params, "stiff", 4) };
    gas = new Gas(road, length, crowd * road.full, N);
    past = new History();
    due = 0;
  }
  const dt = Math.min(lab.delta, 0.04) * num(params, "quick", 15);
  if (dt > 0) {
    if (pressing !== null) gas.brake(pressing, 40, 1 - Math.exp(-dt * 1.5));
    gas.run(dt);
    due += dt;
    const every = SPAN / past.w;
    const by = Math.floor(due / every);
    if (by > 0) {
      due -= by * every;
      past.advance(by);
      for (let i = 0; i < N; i++) past.cell(by, i / N, 1 / N, paint(gas.speed(i) / road.free));
    }
  }

  const ui = Ui.begin(lab);
  const at = layout(ui);
  const { ctx, u } = ui;
  const { ring } = at;
  for (let i = 0; i < N; i++) {
    const a = (-i / N) * Math.PI * 2;
    const wide = 3 + 26 * (gas.rho[i]! / road.full);
    ctx.fillStyle = paint(gas.speed(i) / road.free);
    ctx.beginPath();
    ctx.arc(ring.x * u, ring.y * u, (ring.r + wide / 2) * u, a - (2 * Math.PI) / N - 0.004, a);
    ctx.arc(ring.x * u, ring.y * u, (ring.r - wide / 2) * u, a, a - (2 * Math.PI) / N - 0.004, true);
    ctx.fill();
  }
  const least = Math.min(...gas.rho);
  const most = Math.max(...gas.rho);
  const even = wanted(road, crowd * road.full) * crowd * road.full * 3600;
  ui.panel(ring.x - at.inside / 2, ring.y - 60, at.inside, "Jamitons", steady(road, crowd * road.full) > 0 ? "news outruns drivers: even flow lasts" : "news is too slow: even flow breaks up", [
    ["crowding", `${((least / road.full) * 100).toFixed(0)} to ${((most / road.full) * 100).toFixed(0)}%`],
    ["cars past a point", `${gas.flow().toFixed(0)} an hour`],
    ["evenly spread", `${even.toFixed(0)} an hour`],
    ["cars on the road", `${gas.cars().toFixed(1)}`],
  ]);
  past.draw(ui, at.right, 10, at.width, at.top, "Speed all round the road", `${SPAN / 60} minutes ago`);

  const xs = Array.from({ length: 60 }, (_, i) => ((i + 0.5) / 60) * road.full);
  const good = (r: number): boolean => steady(road, r) > 0;
  const flow = (r: number): number => r * wanted(road, r) * 3600;
  ui.chart(at.right, at.under, at.width, at.low, {
    title: "Cars an hour, by crowding, place by place",
    series: [
      { name: "lasts", colour: C.aqua, x: xs.map((r) => r * 1000), y: xs.map((r) => (good(r) ? flow(r) : Number.NaN)) },
      { name: "breaks up", colour: C.red, x: xs.map((r) => r * 1000), y: xs.map((r) => (good(r) ? Number.NaN : flow(r))) },
      { name: "this road", colour: C.warning, x: Array.from(gas.rho, (r) => r * 1000), y: Array.from(gas.rho, (r, i) => r * gas.speed(i) * 3600), dots: true },
    ],
    x: { min: 0, max: road.full * 1000 },
    y: { min: 0, max: Math.max(2100, ...Array.from(gas.rho, (r, i) => r * gas.speed(i) * 3600)) * 1.08 },
    unit: "cars/km",
  });
  ui.hint("press on the road to slow it there · R: again");
}

export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (event.kind === "wheel") return;
  if (event.kind === "up" || event.kind === "leave") {
    pressing = null;
    return;
  }
  if (event.kind === "move" && pressing === null) return;
  const u = lab.pixelRatio;
  pressing = whereOn(layout(new Ui(null as unknown as OffscreenCanvasRenderingContext2D, lab)).ring, event.x / u, event.y / u);
}
export function key(event: LabKeyEvent, _lab: Lab): void {
  if (event.kind === "down" && event.code === "KeyR") made = "";
}
