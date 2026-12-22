/// <reference path="../../../sdk/web/simlab.d.ts" />
// The Double Bridge: one colony to watch, and three hundred more at once to
// see how often it goes that way.

import { C, num, type Params, Ui } from "../shared/kit.ts";
import { Bridge, choose, type Setup } from "./bridge.ts";

let one: Bridge;
let many: Bridge[] = [];
let made = "";
let owed = 0;
const MANY = 300;
const BINS = 20;
const past = { t: [] as number[], share: [] as number[] };
let again = 0;

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const setup: Setup = { ratio: num(params, "ratio", 2), short: num(params, "short", 20), rate: num(params, "rate", 0.5), k: num(params, "k", 20), n: num(params, "n", 2), fades: num(params, "fades", 0) / 100, opens: num(params, "opens", 0) * 60 };
  const key = JSON.stringify(setup) + again;
  if (key !== made) {
    made = key;
    one = new Bridge(setup, 1 + again * 1000);
    many = Array.from({ length: MANY }, (_, i) => new Bridge(setup, 2 + i + again * 1000));
    past.t.length = past.share.length = 0;
  }
  owed += Math.min(lab.delta, 0.05) * num(params, "quick", 30);
  const DT = 0.25;
  const until = performance.now() + 24;
  while (owed >= DT && one.time < 3600 && performance.now() < until) {
    owed -= DT;
    one.step(DT);
    for (const b of many) b.step(DT);
    if (Math.floor(one.time / 10) !== Math.floor((one.time - DT) / 10)) {
      past.t.push(one.time / 60);
      past.share.push(one.share * 100);
    }
  }
  owed = Math.min(owed, 2);

  const ui = Ui.begin(lab);
  const { ctx, u } = ui;
  const low = 132;
  const top = ui.h - low - 34;
  // The bridge: two arcs from fork to fork, their lengths as asked for.
  const [x0, x1] = [ui.w * 0.2, ui.w * 0.8];
  const mid = top * 0.52;
  const span = x1 - x0;
  // An ellipse's half with semi-axes a and b: find b for the length wanted.
  const unit = span * 1.04;
  const rise = (length: number): number => {
    let [lo, hi] = [0, top];
    for (let i = 0; i < 30; i++) {
      const b = (lo + hi) / 2;
      const a = span / 2;
      const h = ((a - b) / (a + b)) ** 2;
      if ((Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)))) / 2 < length) lo = b;
      else hi = b;
    }
    return (lo + hi) / 2;
  };
  const deep = [rise(unit) || 0, rise(unit * setup.ratio)];
  const fit = Math.min(1, (top * 0.46) / Math.max(deep[0]!, deep[1]!));
  const at = (branch: 0 | 1, share: number): [number, number] => {
    // Even steps along the arc, near enough: by angle, eased for flat arcs.
    const a = Math.PI * (1 - share);
    return [x0 + span / 2 + (span / 2) * Math.cos(a), mid + (branch === 0 ? -1 : 1) * Math.sin(a) * deep[branch]! * fit];
  };
  const marks = [one.nest[0] + one.food[0], one.nest[1] + one.food[1]];
  const all = Math.max(marks[0]! + marks[1]!, 1);
  for (const b of [0, 1] as const) {
    const open = b === 1 || one.time >= setup.opens;
    for (const [colour, wide] of [["#3a3f4c", 20], [`rgba(240, 140, 50, ${open ? 0.08 + 0.8 * (marks[b]! / all) : 0})`, 14]] as const) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = wide * u;
      ctx.lineCap = "round";
      ctx.setLineDash(open ? [] : [4 * u, 26 * u]);
      ctx.beginPath();
      for (let i = 0; i <= 60; i++) {
        const [x, y] = at(b, i / 60);
        if (i) ctx.lineTo(x * u, y * u);
        else ctx.moveTo(x * u, y * u);
      }
      ctx.stroke();
    }
  }
  ctx.setLineDash([]);
  for (const [x, colour, name] of [[x0 - 26, "#8a6a45", "nest"], [x1 + 26, "#46c05a", "food"]] as const) {
    ctx.strokeStyle = "#3a3f4c";
    ctx.lineWidth = 20 * u;
    ctx.beginPath();
    ctx.moveTo(x * u, mid * u);
    ctx.lineTo((x < ui.w / 2 ? x0 : x1) * u, mid * u);
    ctx.stroke();
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(x * u, mid * u, 20 * u, 0, 7);
    ctx.fill();
    ui.text(name, x, mid + 36, { size: 11, align: "center", colour: C.dim });
  }
  one.walkers.forEach((w, i) => {
    const s = w.at / one.long(w.branch);
    const [x, y] = at(w.branch, w.way === 1 ? s : 1 - s);
    ctx.fillStyle = w.way === 1 ? "#f2ede2" : "#c9ff9a";
    const off = ((i * 7919) % 9) - 4;
    ctx.fillRect((x - 1.6) * u, (y + off - 1.6) * u, 3.2 * u, 3.2 * u);
  });
  const now = [one.walkers.filter((w) => w.branch === 0).length, one.walkers.filter((w) => w.branch === 1).length];
  ui.text(`short: ${now[0]} ants on it, ${one.time < setup.opens ? "not open yet" : `chosen ${(choose(one.nest[0], one.nest[1], setup) * 100).toFixed(0)}% of the time`}`, ui.w / 2, mid - deep[0]! * fit + 28, { size: 11, align: "center" });
  ui.text(`${setup.ratio === 1 ? "as long" : `${setup.ratio.toFixed(1)} times as long`}: ${now[1]} ants on it`, ui.w / 2, mid + deep[1]! * fit - 18, { size: 11, align: "center" });

  const y = ui.h - low - 18;
  const wide = Math.min(200, ui.w * 0.31);
  const shares = many.map((b) => b.share);
  const won = shares.filter((v) => v > 0.8).length;
  const lost = shares.filter((v) => v < 0.2).length;
  ui.panel(10, y, wide, "The Double Bridge", `${Math.floor(one.time / 60)} min ${Math.floor(one.time % 60)} s`, [
    ["this colony, short branch", `${(one.share * 100).toFixed(0)}%`],
    [`of ${MANY} colonies`, ""],
    ["settled on the short", `${((won / MANY) * 100).toFixed(0)}%`],
    ["settled on the long", `${((lost / MANY) * 100).toFixed(0)}%`],
    ["undecided", `${(((MANY - won - lost) / MANY) * 100).toFixed(0)}%`],
  ]);
  const half = (ui.w - wide - 40) / 2;
  ui.chart(wide + 20, y, half, low, { title: "Ants taking the short branch (%)", series: [{ name: "", colour: C.orange, x: past.t, y: past.share }], x: { min: 0, max: Math.max(10, one.time / 60) }, y: { min: 0, max: 100 }, unit: "min" });
  // How all the colonies stand.
  const bx = wide + 30 + half;
  ui.box(bx, y, half, low);
  ui.text("All of them, by share on the short", bx + 10, y + 17, { size: 11, bold: true });
  const count = new Array<number>(BINS).fill(0);
  for (const v of shares) count[Math.min(BINS - 1, Math.floor(v * BINS))]!++;
  const most = Math.max(...count, 1);
  const step = (half - 24) / BINS;
  count.forEach((c, i) => {
    const h = ((low - 52) * c) / most;
    ctx.fillStyle = C.blue;
    ctx.beginPath();
    ctx.roundRect((bx + 12 + i * step + 1) * u, (y + low - 20 - h) * u, (step - 2) * u, h * u, [2 * u, 2 * u, 0, 0]);
    ctx.fill();
  });
  for (const [v, a] of [[0, "left"], [50, "center"], [100, "right"]] as const) ui.text(`${v}%`, bx + 12 + (v / 100) * (half - 24), y + low - 7, { size: 9.5, colour: C.dim, align: a });
  ui.hint("R: other colonies");
}
export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") again++;
}
