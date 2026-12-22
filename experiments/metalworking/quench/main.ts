/// <reference path="../../../sdk/web/simlab.d.ts" />
// Quenching: a red-hot round bar goes into water, oil or air, seen end-on in
// three slices: how hot, how stressed, and what the steel has become. Its
// clock runs fast when little is changing and slowly when much is.

import { C, clamp, css, diverging, num, type Params, type Rgb, Ui } from "../shared/kit.ts";
import { glow } from "../shared/metal.ts";
import { BATHS, RINGS, Round, STEELS } from "./round.ts";

let bar: Round;
let made = "";
let phase: "cooling" | "cold" | "in the oven" | "cooling again" | "done" = "cooling";
let rest = 0;
const track = { t: [] as number[], skin: [] as number[], core: [] as number[], pull: [] as number[] };

const MILKY: Rgb = [92, 98, 112];
const PEARL: Rgb = [196, 120, 60];
const HARD: Rgb = [120, 214, 226];

function advance(lab: Lab, params: Params): void {
  const temper = num(params, "temper", 0);
  if (phase === "cold" || phase === "done") {
    rest += lab.delta;
    if (phase === "cold" && temper > 100 && rest > 1.5) {
      bar.oven = temper;
      phase = "in the oven";
    } else if (rest > 9) made = "";
    return;
  }
  const degrees = num(params, "speed", 4);
  for (let i = 0; i < 2; i++) {
    bar.cool(bar.pace(degrees));
    if (phase === "in the oven") {
      if (Math.abs(bar.hot[0]! - temper) < 4 && Math.abs(bar.hot[RINGS - 1]! - temper) < 4) {
        bar.oven = null;
        phase = "cooling again";
      }
    } else if (Math.max(...bar.hot) < 25) {
      phase = phase === "cooling" ? "cold" : "done";
      if (phase === "cold" && temper <= 100) phase = "done";
      rest = 0;
      break;
    }
  }
  track.t.push(Math.max(bar.time, 0.02));
  track.skin.push(bar.hot[RINGS - 1]!);
  track.core.push(bar.hot[0]!);
  track.pull.push(bar.stress[2]![RINGS - 1]! / 1e6);
}

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const key = JSON.stringify([params.steel, params.bath, params.wide, params.from, params.temper]);
  if (key !== made) {
    made = key;
    bar = new Round(num(params, "wide", 40) / 1000, num(params, "from", 860), STEELS[String(params.steel)] ?? STEELS["Plain carbon steel"]!, BATHS[String(params.bath)] ?? BATHS.Water!);
    phase = "cooling";
    rest = 0;
    for (const k of ["t", "skin", "core", "pull"] as const) track[k].length = 0;
  }
  if (lab.delta > 0) advance(lab, params);

  const ui = Ui.begin(lab);
  const { ctx } = ui;
  const u = lab.pixelRatio;
  const side = Math.max(250, ui.w * 0.42);
  const under = ui.panel(10, 10, ui.w - side - 30, "Quenching", phase === "in the oven" ? `tempering at ${num(params, "temper", 0).toFixed(0)} °C for an hour` : phase === "cooling" || phase === "cooling again" ? `${phase}, ${clock(bar.time)}` : `cold after ${clock(bar.time)}: these stresses stay in it`, [
    ["surface", `${bar.hot[RINGS - 1]!.toFixed(0)} °C, ${pull(bar.stress[2]![RINGS - 1]!)}`],
    ["middle", `${bar.hot[0]!.toFixed(0)} °C, ${pull(bar.stress[2]![0]!)}`],
    ["hardness, surface and middle", `${bar.hardness(RINGS - 1).toFixed(0)} and ${bar.hardness(0).toFixed(0)} HV`],
  ]);

  // The bar's end, in three slices.
  const wide = ui.w - side - 30;
  const cx = (10 + wide / 2) * u;
  const cy = ((under + ui.h - 58) / 2 + 2) * u;
  const r = Math.min(wide * u * 0.42, ((ui.h - 58 - under) / 2 - 14) * u);
  if (bar.hot[RINGS - 1]! > 90 && phase === "cooling" && /Water|Oil/.test(String(params.bath))) bubbles(ctx, lab, cx, cy, r, String(params.bath) === "Oil");
  const names = ["heat", "stress along it", "structure"];
  for (let k = 0; k < 3; k++) {
    const a = -Math.PI / 2 + (k * 2 * Math.PI) / 3;
    const b = a + (2 * Math.PI) / 3;
    for (let i = RINGS - 1; i >= 0; i--) {
      const p = bar.pearlite[i]!;
      const m = bar.martensite[i]!;
      const colour = k === 0 ? glow(bar.hot[i]!) : k === 1 ? diverging(bar.stress[2]![i]! / 500e6) : ([0, 1, 2].map((c) => MILKY[c]! * (1 - p - m) + PEARL[c]! * p + HARD[c]! * m) as Rgb);
      ctx.fillStyle = css(colour);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, (r * (i + 1)) / RINGS, a, b);
      ctx.fill();
    }
    ctx.strokeStyle = C.bg;
    ctx.lineWidth = 2.5 * u;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
    ctx.stroke();
    // The slice's name, just outside its middle.
    const q = (a + b) / 2;
    const x = (cx + (r + 8 * u) * Math.cos(q)) / u;
    const y = (cy + (r + 10 * u) * Math.sin(q)) / u;
    ui.text(names[k]!, x, y + 4, { size: 10.5, colour: C.dim, align: k === 0 ? "left" : k === 1 ? "center" : "right" });
  }

  const left = ui.w - side - 10;
  const each = (ui.h - 30 - 16) / 2;
  const at = Array.from({ length: RINGS }, (_, i) => bar.middle(i) * 1000);
  const mpa = (k: number): number[] => Array.from(bar.stress[k]!, (v) => v / 1e6);
  const all = bar.stress.flatMap((s) => Array.from(s, (v) => v / 1e6));
  ui.chart(left, 10, side, each, {
    title: "Stress from the middle out (MPa)",
    series: [
      { name: "", colour: C.line, x: [0, bar.radius * 1000], y: [0, 0], width: 1 },
      { name: "along", colour: C.orange, x: at, y: mpa(2) },
      { name: "round", colour: C.blue, x: at, y: mpa(1) },
      { name: "outward", colour: C.aqua, x: at, y: mpa(0) },
    ],
    x: { min: 0, max: bar.radius * 1000 },
    y: { min: Math.min(-200, ...all) * 1.08, max: Math.max(200, ...all) * 1.08 },
    unit: "mm",
  });
  ui.chart(left, 18 + each, side, each, {
    title: "Temperature (°C) against time",
    series: [
      { name: "surface", colour: C.blue, x: track.t, y: track.skin },
      { name: "middle", colour: C.orange, x: track.t, y: track.core },
    ],
    x: { min: 0.1, max: Math.max(100, track.t[track.t.length - 1] ?? 1), log: true },
    y: { min: 0, max: num(params, "from", 860) * 1.05 },
    unit: "s",
  });
  ui.legend(12, ui.h - 26, [["austenite", css(MILKY)], ["pearlite", css(PEARL)], ["martensite", css(HARD)]]);
  ui.hint("R: do it again");
}

const clock = (t: number): string => (t < 100 ? `${t.toFixed(1)} s` : t < 6000 ? `${(t / 60).toFixed(0)} min` : `${(t / 3600).toFixed(1)} h`);
const pull = (s: number): string => (Math.abs(s) < 5e6 ? "no stress" : `${Math.abs(s / 1e6).toFixed(0)} MPa ${s > 0 ? "pull" : "squeeze"}`);

/** Steam round a hot bar. */
function bubbles(ctx: OffscreenCanvasRenderingContext2D, lab: Lab, cx: number, cy: number, r: number, oil: boolean): void {
  const u = lab.pixelRatio;
  ctx.fillStyle = oil ? "rgba(110, 90, 40, 0.14)" : "rgba(60, 110, 160, 0.14)";
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.09, 0, Math.PI * 2);
  ctx.fill();
  const heat = clamp((bar.hot[RINGS - 1]! - 90) / 300, 0, 1);
  ctx.fillStyle = oil ? "rgba(220, 200, 150, 0.3)" : "rgba(200, 225, 245, 0.35)";
  const many = Math.round(70 * heat);
  for (let i = 0; i < many; i++) {
    const a = i * 2.399;
    const life = (lab.time * (0.7 + (i % 5) * 0.12) + i * 0.37) % 1;
    const x = cx + r * 1.03 * Math.cos(a);
    const y = cy + r * 1.03 * Math.sin(a) - life * 26 * u;
    if (Math.hypot(x - cx, y - cy) < r) continue;
    ctx.beginPath();
    ctx.arc(x, y, (0.8 + 1.8 * life) * u, 0, Math.PI * 2);
    ctx.fill();
  }
}
export function key(event: LabKeyEvent, _lab: Lab): void {
  if (event.kind === "down" && event.code === "KeyR") made = "";
}
