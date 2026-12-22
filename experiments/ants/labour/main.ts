/// <reference path="../../../sdk/web/simlab.d.ts" />
// Division of Labour: a nest of a hundred or so ants with three jobs to be
// done and nobody to share them out. Click a chamber to take away the ants
// who mostly work there.

import { C, clamp, num, type Params, random, Ui } from "../shared/kit.ts";
import { JOBS, Nest, type Rules } from "./nest.ts";

const COLOURS = [C.magenta, C.yellow, C.green];
const CRIES = ["hungry brood", "rubbish", "empty stores"];
let nest: Nest;
let made = "";
let owed = 0;
/** Where each ant is on the pane (shares of the nest's box), and where she is off to. */
let px = new Float32Array(0);
let py = new Float32Array(0);
let tx = new Float32Array(0);
let ty = new Float32Array(0);
const rand = random(5);
/** Chambers: middle and half-axes, in shares of the nest's box. The last is where the idle sit. */
const ROOMS = [[0.24, 0.3, 0.17, 0.17], [0.24, 0.74, 0.17, 0.16], [0.8, 0.2, 0.15, 0.13], [0.62, 0.68, 0.2, 0.2]] as const;
const past = { t: [] as number[], at: [[], [], []] as number[][], cry: [[], [], []] as number[][], division: [] as number[] };
let box = { x: 0, y: 0, w: 1, h: 1 };
let told = "";

function goal(i: number): void {
  const room = ROOMS[nest.doing[i]! < 0 ? 3 : nest.doing[i]!]!;
  const a = rand() * Math.PI * 2;
  const r = Math.sqrt(rand()) * 0.88;
  tx[i] = room[0] + room[2] * r * Math.cos(a);
  ty[i] = room[1] + room[3] * r * Math.sin(a);
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const count = Math.round(num(params, "ants", 120));
  const rules: Rules = { needs: [num(params, "brood", 1.5), num(params, "rubbish", 1), num(params, "stores", 2)], tires: num(params, "tires", 0.1), unlike: num(params, "unlike", 0.4), learns: num(params, "learns", 0.3) };
  const key = JSON.stringify([count, rules.unlike]);
  if (key !== made) {
    made = key;
    nest = new Nest(count, rules, 1);
    px = new Float32Array(count);
    py = new Float32Array(count);
    tx = new Float32Array(count);
    ty = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      goal(i);
      px[i] = tx[i]!;
      py[i] = ty[i]!;
    }
    past.t.length = past.division.length = 0;
    for (const k of [past.at, past.cry]) for (const a of k) a.length = 0;
    told = "";
  }
  nest.rules = rules;
  const DT = 0.25;
  owed += Math.min(lab.delta, 0.05) * num(params, "quick", 8);
  while (owed >= DT) {
    owed -= DT;
    const before = nest.doing.slice();
    nest.step(DT);
    for (let i = 0; i < count; i++) if (nest.doing[i] !== before[i] || rand() < 0.04 * DT) goal(i);
    if (Math.floor(nest.time) !== Math.floor(nest.time - DT)) {
      past.t.push(nest.time / 60);
      nest.at.forEach((v, j) => past.at[j]!.push(v));
      nest.cry.forEach((v, j) => past.cry[j]!.push(v));
      past.division.push(nest.division());
      if (past.t.length > 900) for (const a of [past.t, past.division, ...past.at, ...past.cry]) a.shift();
    }
  }
  const go = Math.min(1, lab.delta * 2.5 * Math.sqrt(num(params, "quick", 8) / 8));
  for (let i = 0; i < count; i++) {
    px[i]! += (tx[i]! - px[i]!) * go;
    py[i]! += (ty[i]! - py[i]!) * go;
  }

  const ui = Ui.begin(lab);
  const { ctx, u } = ui;
  const side = Math.min(280, ui.w * 0.44);
  box = { x: 10, y: 10, w: ui.w - side - 30, h: ui.h - 40 };
  ctx.fillStyle = "#1d1712";
  ctx.beginPath();
  ctx.roundRect(box.x * u, box.y * u, box.w * u, box.h * u, 6 * u);
  ctx.fill();
  const X = (s: number): number => (box.x + s * box.w) * u;
  const Y = (s: number): number => (box.y + s * box.h) * u;
  // Galleries, then chambers, each glowing by how loud its cry is.
  ctx.strokeStyle = "#0f0b08";
  ctx.lineWidth = 13 * u;
  ctx.lineCap = "round";
  for (const [a, b] of [[0, 3], [1, 3], [2, 3], [0, 1]] as const) {
    ctx.beginPath();
    ctx.moveTo(X(ROOMS[a]![0]), Y(ROOMS[a]![1]));
    ctx.lineTo(X(ROOMS[b]![0]), Y(ROOMS[b]![1]));
    ctx.stroke();
  }
  ROOMS.forEach((r, j) => {
    ctx.fillStyle = "#0f0b08";
    ctx.beginPath();
    ctx.ellipse(X(r[0]), Y(r[1]), r[2] * box.w * u, r[3] * box.h * u, 0, 0, 7);
    ctx.fill();
    if (j < 3) {
      ctx.globalAlpha = clamp(nest.cry[j]! / 60, 0, 1) * 0.6;
      ctx.fillStyle = COLOURS[j]!;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = COLOURS[j]!;
      ctx.lineWidth = 1.2 * u;
      ctx.stroke();
    }
    const y = box.y + (r[1] - r[3]) * box.h - 5;
    ui.text(j < 3 ? `${JOBS[j]!}: ${nest.at[j]}` : `idle: ${nest.living() - nest.at[0] - nest.at[1] - nest.at[2]}`, box.x + r[0] * box.w, y, { size: 11, align: "center", bold: j < 3 });
  });
  for (let i = 0; i < count; i++) {
    if (!nest.here[i]) continue;
    const c = nest.calling(i);
    ctx.fillStyle = c < 0 ? "#d8d2c6" : COLOURS[c]!;
    ctx.strokeStyle = "#0b0906";
    ctx.lineWidth = u;
    ctx.beginPath();
    ctx.ellipse(X(px[i]!), Y(py[i]!), 4.2 * u, 2.7 * u, Math.atan2(ty[i]! - py[i]!, tx[i]! - px[i]!) || i, 0, 7);
    ctx.fill();
    ctx.stroke();
  }

  const left = ui.w - side - 10;
  const under = ui.panel(left, 10, side, "Division of Labour", told || `${nest.living()} ants, ${Math.floor(nest.time / 60)} min ${Math.floor(nest.time % 60)} s`, [
    ["set in their ways", `${(nest.division() * 100).toFixed(0)}%`],
    ...CRIES.map((c, j) => [c, `${nest.cry[j]!.toFixed(0)} of 100`] as [string, string]),
  ]);
  const room = (ui.h - under - 40) / 3 - 6;
  const span = { min: past.t[0] ?? 0, max: Math.max((past.t[0] ?? 0) + 5, past.t[past.t.length - 1] ?? 0) };
  const three = (a: number[][]): { name: string; colour: string; x: number[]; y: number[]; width: number }[] => a.map((y, j) => ({ name: "", colour: COLOURS[j]!, x: past.t, y, width: 1.4 }));
  ui.chart(left, under + 6, side, room, { title: "Ants at each job", series: three(past.at), x: span, y: { min: 0, max: Math.max(10, ...past.at.flat()) * 1.1 }, unit: "min" });
  ui.chart(left, under + 12 + room, side, room, { title: "How loud each cry is", series: three(past.cry), x: span, y: { min: 0, max: Math.max(30, ...past.cry.flat()) * 1.1 }, unit: "min" });
  // Every ant's thresholds: a column each, sorted by calling. Bright: minds soon.
  const ty0 = under + 18 + 2 * room;
  ui.box(left, ty0, side, room);
  ui.text("How soon each ant minds each cry", left + 10, ty0 + 17, { size: 11, bold: true });
  const order = Array.from({ length: count }, (_, i) => i).filter((i) => nest.here[i]);
  const lowest = (i: number): number => {
    const t = nest.theta.subarray(i * 3, i * 3 + 3);
    const j = t[0]! <= t[1]! && t[0]! <= t[2]! ? 0 : t[1]! <= t[2]! ? 1 : 2;
    return j * 1000 + t[j]!;
  };
  order.sort((a, b) => lowest(a) - lowest(b));
  const wide = (side - 20) / Math.max(order.length, 1);
  const tall = (room - 32) / 3;
  order.forEach((i, k) => {
    for (let j = 0; j < 3; j++) {
      ctx.globalAlpha = 0.08 + 0.92 * (1 - Math.log(nest.theta[i * 3 + j]!) / Math.log(100));
      ctx.fillStyle = COLOURS[j]!;
      ctx.fillRect((left + 10 + k * wide) * u, (ty0 + 25 + j * tall) * u, Math.max(wide * u - 0.5, 1), (tall - 1.5) * u);
    }
  });
  ctx.globalAlpha = 1;
  ui.hint("click a chamber: take its regular workers away · B: bring them back · R: again");
}
export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (event.kind !== "down" || !nest) return;
  const u = lab.pixelRatio;
  const x = (event.x / u - box.x) / box.w;
  const y = (event.y / u - box.y) / box.h;
  for (let j = 0; j < 3; j++) {
    const r = ROOMS[j]!;
    if (((x - r[0]) / r[2]) ** 2 + ((y - r[1]) / r[3]) ** 2 < 1) told = `${nest.remove(j)} taken away from ${JOBS[j]}`;
  }
}
export function key(event: LabKeyEvent): void {
  if (event.kind !== "down") return;
  if (event.code === "KeyR") made = "";
  if (event.code === "KeyB") {
    nest?.restore();
    told = "";
  }
}
