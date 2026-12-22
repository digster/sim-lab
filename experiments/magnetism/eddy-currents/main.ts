/// <reference path="../../../sdk/web/simlab.d.ts" />
// Eddy Currents: a metal sheet slides under magnets. Currents swirl in it
// (sheet.ts); at low speed they drag, which brakes roller coasters, and at
// high speed they push the magnets up, which floats trains.

import { C, clamp, diverging, num, type Params, Ui } from "../shared/kit.ts";
import { METALS, MU0 } from "../shared/units.ts";
import { type Magnet2, N, PATCH, Sheet } from "./sheet.ts";

const sheet = new Sheet();
let built = "";
let speed = 12;
let now = { drag: 0, lift: 0, power: 0 };
let curve: { v: number[]; drag: number[]; lift: number[] } = { v: [], drag: [], lift: [] };
let slid = 0;
let magnets: Magnet2[] = [];
const picture = new OffscreenCanvas(N, N);
const pixels = new ImageData(N, N);

const ARRANGED: Record<string, () => Magnet2[]> = {
  "One pole": () => [{ x: 0, y: 0, a: 0.035, b: 0.04, field: 0.6 }],
  "North, then south": () => [{ x: -0.045, y: 0, a: 0.035, b: 0.045, field: 0.6 }, { x: 0.045, y: 0, a: 0.035, b: 0.045, field: -0.6 }],
  "A train's row": () => [-0.12, -0.04, 0.04, 0.12].map((x, i) => ({ x, y: 0, a: 0.034, b: 0.05, field: i % 2 ? -0.6 : 0.6 })),
};
/** The cart the magnets ride on when it is left to brake (kg). */
const CART = 400;

export function setup(): void {
  built = "";
}

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const metal = METALS[String(params.metal)] ?? METALS.Aluminium!;
  const conductance = (metal.sigma * num(params, "thickness", 4)) / 1000;
  const height = num(params, "height", 8) / 1000;
  const top = num(params, "speed", 12);
  const key = JSON.stringify([params.magnets, height, conductance]);
  if (key !== built) {
    built = key;
    magnets = (ARRANGED[String(params.magnets)] ?? ARRANGED["North, then south"]!)();
    sheet.place(magnets, height);
    curve = { v: [], drag: [], lift: [] };
    for (let i = 0; i <= 60; i++) {
      const v = (i / 60) ** 1.6 * 100;
      const f = sheet.run(v, conductance);
      curve.v.push(v);
      curve.drag.push(f.drag);
      curve.lift.push(f.lift);
    }
  }
  const dt = Math.min(lab.delta, 0.05);
  if (params.brake === true) {
    // Left alone, the cart slows by its own drag, then is pushed off again.
    speed -= (now.drag / CART) * dt * num(params, "quick", 1);
    if (speed < 0.05) speed = top;
  } else speed += (top - speed) * Math.min(1, dt * 8);
  now = sheet.run(speed, conductance);
  // Drawn far slower than life, so the sheet can be seen to move.
  slid = (slid + speed * dt * 0.02) % 0.05;

  const ui = Ui.begin(lab);
  const { ctx, u } = ui;
  const side = Math.min(ui.h - 66, ui.w * 0.56);
  const ox = 10;
  const oy = 44;
  // The field at the sheet, currents' own included, as colour.
  const own = String(params.show) !== "The magnets' field";
  const most = 0.6;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const at = (N - 1 - j) * N + i;
      const b = (own ? sheet.b0[at]! + sheet.own[at]! : sheet.b0[at]!) / most;
      const c = diverging(clamp(b * 1.3, -1, 1));
      const k = (j * N + i) * 4;
      pixels.data[k] = c[0] * 0.62;
      pixels.data[k + 1] = c[1] * 0.62;
      pixels.data[k + 2] = c[2] * 0.62;
      pixels.data[k + 3] = 255;
    }
  }
  picture.getContext("2d")!.putImageData(pixels, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.save();
  ctx.beginPath();
  ctx.rect(ox * u, oy * u, side * u, side * u);
  ctx.clip();
  ctx.drawImage(picture, ox * u, oy * u, side * u, side * u);
  const X = (x: number): number => (ox + (x / PATCH + 0.5) * side) * u;
  const Y = (y: number): number => (oy + (0.5 - y / PATCH) * side) * u;
  // Marks on the metal, sliding.
  ctx.fillStyle = "rgba(255,255,255,0.13)";
  for (let i = -5; i < 6; i++) for (let j = -4; j < 5; j++) ctx.fillRect(X(i * 0.05 + slid) - u, Y(j * 0.05) - u, 2 * u, 2 * u);
  // The currents: contours of ψ, thicker with more current.
  const peak = Math.max(1e-9, ...sheet.psi.map(Math.abs));
  const step = Math.max(peak / 9, 1);
  ctx.lineWidth = 1.7 * u;
  for (const sign of [1, -1]) {
    ctx.strokeStyle = sign > 0 ? "rgba(255, 214, 102, 0.95)" : "rgba(130, 235, 215, 0.95)";
    ctx.beginPath();
    for (let level = step / 2; level < peak; level += step) contour(ctx, sign * level, X, Y);
    ctx.stroke();
  }
  // The magnets above it.
  ctx.lineWidth = 2 * u;
  for (const m of magnets) {
    ctx.strokeStyle = m.field > 0 ? "#ff8a78" : "#7ab0ff";
    ctx.strokeRect(X(m.x - m.a), Y(m.y + m.b), (2 * m.a * side * u) / PATCH, (2 * m.b * side * u) / PATCH);
    ui.text(m.field > 0 ? "N" : "S", X(m.x) / u, Y(m.y) / u + 5, { size: 14, bold: true, align: "center" });
  }
  ctx.restore();
  // Which way the sheet goes.
  ui.text(`the sheet slides this way at ${speed.toFixed(1)} m/s`, ox + 8, oy + side - 10, { size: 11 });
  ctx.strokeStyle = C.text;
  ctx.beginPath();
  const ax = (ox + 206) * u;
  const ay = (oy + side - 14) * u;
  ctx.moveTo(ax, ay);
  ctx.lineTo(ax + 26 * u, ay);
  ctx.lineTo(ax + 20 * u, ay - 4 * u);
  ctx.moveTo(ax + 26 * u, ay);
  ctx.lineTo(ax + 20 * u, ay + 4 * u);
  ctx.stroke();

  ui.text("Eddy Currents", 12, 20, { size: 13, bold: true });
  const w = 2 / (MU0 * Math.max(conductance, 1));
  ui.text(metal.sigma === 0 ? "plastic does not conduct: nothing happens" : `${num(params, "thickness", 4)} mm of ${String(params.metal).toLowerCase()}: its own field takes over above ${w.toFixed(1)} m/s`, 12, 35, { size: 11, colour: C.dim });
  const x0 = ox + side + 12;
  const cw = ui.w - x0 - 10;
  const bottom = ui.panel(x0, oy, cw, "On the magnets", "", [["drag", `${now.drag.toFixed(1)} N`], ["lift", `${now.lift.toFixed(1)} N`], ["lift over drag", now.drag > 1e-6 ? (now.lift / now.drag).toFixed(2) : "–"], ["heating the sheet with", `${now.power.toFixed(0)} W`]]);
  const all = Math.max(0.5, ...curve.drag, ...curve.lift);
  ui.chart(x0, bottom + 8, cw, oy + side - bottom - 8, {
    title: "Drag and lift (N), by speed",
    series: [
      { name: "drag", colour: C.orange, x: curve.v, y: curve.drag },
      { name: "lift", colour: C.blue, x: curve.v, y: curve.lift },
      { name: "", colour: C.warning, x: [speed, speed], y: [now.drag, now.lift], dots: true, width: 3.5 },
    ],
    x: { min: 0, max: Math.min(100, Math.max(20, w * 5, speed * 1.3)) },
    y: { min: 0, max: all * 1.1 },
    unit: "m/s",
  });
  ui.hint("yellow and green loops turn opposite ways");
}

/** Adds the contour of ψ at a level to the path, by marching squares. */
function contour(ctx: OffscreenCanvasRenderingContext2D, level: number, X: (x: number) => number, Y: (y: number) => number): void {
  const psi = sheet.psi;
  const h = PATCH / N;
  const at = (i: number, j: number): number => psi[j * N + i]! - level;
  for (let j = 0; j + 1 < N; j++) {
    for (let i = 0; i + 1 < N; i++) {
      const v = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)] as const;
      const hits: [number, number][] = [];
      const cross = (a: number, b: number, ax: number, ay: number, bx: number, by: number): void => {
        if (a > 0 === b > 0) return;
        const t = a / (a - b);
        hits.push([(i + 0.5 + ax + (bx - ax) * t) * h - PATCH / 2, (j + 0.5 + ay + (by - ay) * t) * h - PATCH / 2]);
      };
      cross(v[0], v[1], 0, 0, 1, 0);
      cross(v[1], v[2], 1, 0, 1, 1);
      cross(v[2], v[3], 1, 1, 0, 1);
      cross(v[3], v[0], 0, 1, 0, 0);
      for (let k = 0; k + 1 < hits.length; k += 2) {
        ctx.moveTo(X(hits[k]![0]), Y(hits[k]![1]));
        ctx.lineTo(X(hits[k + 1]![0]), Y(hits[k + 1]![1]));
      }
    }
  }
}
