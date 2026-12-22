/// <reference path="../../../sdk/web/simlab.d.ts" />
// Street Networks: houses choose their places, streets grow out to them, and
// how busy a street is decides where the next houses want to be.

import { C, clamp, css, num, type Params, Plane, ramp, Ui } from "../shared/kit.ts";
import { SIZE, Town } from "./network.ts";

let town: Town;
let made = "";
let owed = 0;
let again = 0;
let count = 0;
const plane = new Plane(0, 0, SIZE, SIZE);
const past = { n: [] as number[], long: [] as number[], blocks: [] as number[] };

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const key = String(again);
  if (key !== made) {
    made = key;
    town = new Town(1 + again);
    count = 0;
    past.n.length = past.long.length = past.blocks.length = 0;
  }
  const most = num(params, "houses", 600);
  if (lab.delta > 0) {
    owed += Math.min(lab.delta, 0.05) * num(params, "speed", 40);
    const until = performance.now() + 20;
    while (owed >= 1 && performance.now() < until) {
      owed--;
      if (town.houses.length < most) town.settle({ access: num(params, "access", 1), choosy: num(params, "choosy", 3) });
      else if (town.houses.every((h) => h.joined)) break;
      for (let k = 0; k < Math.round(num(params, "pace", 4)); k++) town.build();
      if (++count % 12 === 0) town.traffic(30);
      if (count % 5 === 0) {
        past.n.push(town.houses.length);
        past.long.push(town.length);
        past.blocks.push(town.blocks());
      }
    }
    owed = Math.min(owed, 2);
  }
  const ui = Ui.begin(lab);
  const { ctx, u } = ui;
  const side = Math.min(236, ui.w * 0.37);
  plane.fit(lab, [8, 8, side + 18, 24]);
  const s = plane.scale;
  const by = String(params.colour);
  // Streets: the busier the wider.
  ctx.lineCap = "round";
  for (let i = 0; i < town.x.length; i++) {
    for (const j of town.near[i]!) {
      if (j < i) continue;
      const b = Math.sqrt((town.busy[i]! + town.busy[j]!) / 2);
      ctx.strokeStyle = by === "Traffic" ? css(ramp(0.15 + 0.85 * b)) : `rgb(${118 + 130 * b}, ${124 + 110 * b}, ${138 + 60 * b})`;
      ctx.lineWidth = Math.max(0.7 * u, (0.14 + 1.1 * b) * s);
      ctx.beginPath();
      ctx.moveTo(plane.x(town.x[i]!), plane.y(town.y[i]!));
      ctx.lineTo(plane.x(town.x[j]!), plane.y(town.y[j]!));
      ctx.stroke();
    }
  }
  const dear = Math.max(1, ...town.houses.map((h) => h.price));
  for (const h of town.houses) {
    ctx.fillStyle = h.joined ? (by === "Traffic" ? "#c9d1de" : css(ramp(0.2 + (0.8 * h.price) / dear))) : C.red;
    const r = 0.42 * s;
    ctx.fillRect(plane.x(h.x) - r, plane.y(h.y) - r, 2 * r, 2 * r);
  }
  const left = ui.w - side - 8;
  const n = town.houses.length;
  const under = ui.panel(left, 8, side, "Street Networks", `${n} houses of ${most}`, [
    ["streets", `${town.length.toFixed(0)} long`],
    ["for each house", n ? (town.length / n).toFixed(1) : "–"],
    ["closed blocks", `${Math.max(0, town.blocks())}`],
    ["waiting for a street", `${town.houses.filter((h) => !h.joined).length}`],
  ]);
  const room = (ui.h - under - 44) / 2;
  const xs = Array.from({ length: 40 }, (_, i) => 10 * (most / 10) ** (i / 39));
  const at = past.n.length ? past.long[past.long.length - 1]! / past.n[past.n.length - 1]! : 1;
  ui.chart(left, under + 8, side, room, {
    title: "Streets' length against houses",
    series: [
      { name: "in step with them", colour: C.dim, x: xs, y: xs.map((x) => at * x), width: 1 },
      { name: "this town", colour: C.orange, x: past.n, y: past.long },
    ],
    x: { min: 10, max: Math.max(100, most), log: true },
    y: { min: 20, max: 4000, log: true },
  });
  ui.chart(left, under + 14 + room, side, room, { title: "Closed blocks", series: [{ name: "", colour: C.aqua, x: past.n, y: past.blocks }], x: { min: 0, max: most }, y: { min: 0, max: Math.max(10, ...past.blocks) * 1.1 }, unit: "houses" });
  if (by === "Traffic") ui.legend(12, ui.h - 34, [["quiet", css(ramp(0.15))], ["busy", css(ramp(0.6))], ["everyone passes", css(ramp(1))]]);
  else ui.legend(12, ui.h - 34, [["cheap", css(ramp(0.2))], ["dear", css(ramp(clamp(1, 0, 1)))]]);
  ui.hint("click: build a house there · R: another town");
}
export function pointer(event: LabPointerEvent): void {
  if (!town || event.kind !== "down") return;
  const [x, y] = plane.at(event.x, event.y);
  if (x > 0 && y > 0 && x < SIZE && y < SIZE) town.houses.push({ x, y, joined: false, price: town.density(x, y) / 6 });
}
export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") again++;
}
