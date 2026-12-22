/// <reference path="../../../sdk/web/simlab.d.ts" />
// Eaters and Eaten: prey across, predators up, and the point that is both
// going round. Click to start from somewhere else; make the pasture richer
// and see what it does.

import { C, clamp, css, num, type Params, ramp, Ui } from "../shared/kit.ts";
import { balance, change, type Food, hump, kept, type State, steady, step } from "./food.ts";

const DT = 0.02;
let now: State = [0.5, 0.2, 8];
let twin: State = [0.5, 0.2, 8];
let made = "";
const trail: State[] = [];
const past = { t: [] as number[], x: [] as number[], y: [] as number[], z: [] as number[] };
let clock = 0;
let box = { x: 0, y: 0, w: 1, h: 1, mx: 1, my: 1 };

function start(f: Food, at: [number, number] | null = null): void {
  const b = balance(f);
  now = at ? [Math.max(at[0], 0.001), Math.max(at[1], 0.001), 8] : [clamp((b?.x ?? 0.5) * 1.6, 0.02, f.rich * 0.95), (b?.y ?? 0.2) * 0.7, 8];
  twin = [now[0] * 1.001, now[1], now[2]];
  trail.length = past.t.length = past.x.length = past.y.length = past.z.length = 0;
  clock = 0;
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const model = String(params.model) as Food["model"];
  const three = model === "Three levels";
  const f: Food = { model, rich: num(params, "rich", 1), greed: num(params, "greed", 5), full: Math.max(num(params, "full", 3), 0.01), death: num(params, "death", 0.4) };
  if (model !== made) {
    made = model;
    start(f);
  }
  let left = Math.min(lab.delta, 0.05) * num(params, "quick", 6) * (three ? 6 : 1);
  while (left > 0) {
    left -= DT;
    now = step(f, now, DT);
    twin = step(f, twin, DT);
    clock += DT;
    if (Math.floor(clock / (three ? 0.6 : 0.1)) !== Math.floor((clock - DT) / (three ? 0.6 : 0.1))) {
      trail.push([...now]);
      if (trail.length > 1400) trail.shift();
      past.t.push(clock);
      past.x.push(now[0]);
      past.y.push(now[1]);
      past.z.push(three ? twin[2] : now[2]);
      if (past.t.length > 700) for (const k of ["t", "x", "y", "z"] as const) past[k].shift();
    }
  }

  const ui = Ui.begin(lab);
  const { ctx, u } = ui;
  const side = Math.min(290, ui.w * 0.44);
  const area = { x: 34, y: 12, w: ui.w - side - 54, h: ui.h - 58 };
  const b = balance(f);
  const seen = [...trail.slice(-600), now];
  const mx = Math.max(f.model === "Lotka-Volterra" ? (b?.x ?? 1) * 3 : f.rich * 1.05, ...seen.map((s) => s[0] * 1.05));
  const my = Math.max((b?.y ?? 0.3) * 2, ...seen.map((s) => s[1] * 1.08));
  box = { ...area, mx, my };
  const X = (v: number): number => (area.x + (v / mx) * area.w) * u;
  const Y = (v: number): number => (area.y + area.h - (v / my) * area.h) * u;
  ui.box(area.x, area.y, area.w, area.h);
  if (three) basin(ui, area);
  else {
    // Which way things go from every place.
    ctx.strokeStyle = "rgba(150, 165, 190, 0.38)";
    ctx.lineWidth = u;
    for (let j = 0; j < 15; j++) {
      for (let i = 0; i < 17; i++) {
        const s: State = [((i + 0.5) / 17) * mx, ((j + 0.5) / 15) * my, 0];
        const [dx, dy] = change(f, s);
        const vx = (dx / mx) * area.w;
        const vy = (-dy / my) * area.h;
        const l = Math.hypot(vx, vy) || 1;
        const k = (8 * u) / l;
        ctx.beginPath();
        ctx.moveTo(X(s[0]) - vx * k * 0.5, Y(s[1]) - vy * k * 0.5);
        ctx.lineTo(X(s[0]) + vx * k * 0.5, Y(s[1]) + vy * k * 0.5);
        ctx.stroke();
        ctx.fillStyle = "rgba(150, 165, 190, 0.55)";
        ctx.beginPath();
        ctx.arc(X(s[0]) + vx * k * 0.5, Y(s[1]) + vy * k * 0.5, 1.4 * u, 0, 7);
        ctx.fill();
      }
    }
    // Where prey hold steady, and where predators do.
    ctx.save();
    ctx.beginPath();
    ctx.rect(area.x * u, area.y * u, area.w * u, area.h * u);
    ctx.clip();
    ctx.lineWidth = 1.8 * u;
    ctx.strokeStyle = C.yellow;
    ctx.beginPath();
    for (let i = 0; i <= 80; i++) {
      const x = (i / 80) * mx;
      const y = f.model === "Lotka-Volterra" ? 1 / f.greed : ((1 - x / f.rich) * (1 + f.full * x)) / f.greed;
      if (i) ctx.lineTo(X(x), Y(y));
      else ctx.moveTo(X(x), Y(y));
    }
    ctx.stroke();
    if (b) {
      ctx.strokeStyle = C.red;
      ctx.beginPath();
      ctx.moveTo(X(b.x), Y(0));
      ctx.lineTo(X(b.x), Y(my));
      ctx.stroke();
    }
    ctx.lineWidth = 1.6 * u;
    for (let i = 1; i < trail.length; i++) {
      ctx.strokeStyle = `rgba(110, 175, 255, ${0.08 + 0.85 * (i / trail.length) ** 2})`;
      ctx.beginPath();
      ctx.moveTo(X(trail[i - 1]![0]), Y(trail[i - 1]![1]));
      ctx.lineTo(X(trail[i]![0]), Y(trail[i]![1]));
      ctx.stroke();
    }
    ctx.restore();
    if (b) {
      ctx.fillStyle = steady(f) ? C.good : C.bg;
      ctx.strokeStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(X(b.x), Y(b.y), 4.5 * u, 0, 7);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(X(now[0]), Y(now[1]), 5 * u, 0, 7);
    ctx.fill();
    ui.legend(area.x + 8, area.y + area.h + 8, [["prey hold steady", C.yellow], ["predators hold steady", C.red]]);
  }
  ui.text(three ? "grass, grazers and hunters, turning slowly" : "prey →", area.x + area.w - 6, area.y + area.h - 7, { size: 10, colour: C.dim, align: "right" });
  if (!three) ui.text("predators ↑", area.x + 6, area.y + 14, { size: 10, colour: C.dim });

  const at = ui.w - side - 8;
  const word = three ? "three levels: it never repeats" : f.model === "Lotka-Volterra" ? "round for ever, wherever it starts" : !b ? "too little to live on: predators die out" : steady(f) ? "it settles" : "it goes round for ever";
  const under = ui.panel(at, 10, side, model, word, [
    ["prey", now[0].toFixed(3)],
    ["predators", now[1].toFixed(3)],
    ...(three ? ([["hunters of predators", now[2].toFixed(2)], ["its twin, begun 0.1% off", twin[2].toFixed(2)]] as [string, string][]) : f.model === "Lotka-Volterra" ? ([["what never changes", kept(f, now).toFixed(4)]] as [string, string][]) : ([["fewest prey this time round", Math.min(...past.x.slice(-250), now[0]).toExponential(1)]] as [string, string][])),
    ...(!three && f.model !== "Lotka-Volterra" && b ? ([["balance, and top of the hump", `${b.x.toFixed(2)}, ${Math.max(0, hump(f)).toFixed(2)}`]] as [string, string][]) : []),
  ]);
  const room = (ui.h - under - 40) / 2 - 4;
  const span = { min: past.t[0] ?? 0, max: Math.max((past.t[0] ?? 0) + (three ? 400 : 60), past.t[past.t.length - 1] ?? 0) };
  ui.chart(at, under + 8, side, room, {
    title: three ? "Grazers" : "Prey and predators",
    series: three ? [{ name: "", colour: C.yellow, x: past.t, y: past.y, width: 1.3 }] : [{ name: "prey", colour: C.yellow, x: past.t, y: past.x }, { name: "predators", colour: C.red, x: past.t, y: past.y }],
    x: span,
    y: { min: 0, max: Math.max(0.1, ...past.y, ...(three ? [] : past.x)) * 1.1 },
  });
  const zs = trail.slice(-past.t.length).map((s) => s[2]);
  ui.chart(at, under + 16 + room, side, room, three
    ? {
        title: "Hunters, and those of the twin",
        series: [{ name: "this one", colour: C.red, x: past.t.slice(-zs.length), y: zs }, { name: "twin", colour: C.violet, x: past.t, y: past.z, width: 1.2 }],
        x: span,
        y: { min: Math.min(7, ...zs) * 0.98, max: Math.max(10, ...zs) * 1.02 },
      }
    : {
        title: "The same, on a scale of tens",
        series: [{ name: "", colour: C.yellow, x: past.t, y: past.x.map((v) => Math.max(v, 1e-9)) }, { name: "", colour: C.red, x: past.t, y: past.y.map((v) => Math.max(v, 1e-9)) }],
        x: span,
        y: { min: Math.max(1e-9, Math.min(0.01, ...past.x, ...past.y) * 0.5), max: Math.max(2, ...past.x, ...past.y) * 1.5, log: true },
      });
  ui.hint(three ? "R: from the start" : "click anywhere on the map to start from there");
}
/** The three-level world's path, seen from a point walking round it. */
function basin(ui: Ui, a: { x: number; y: number; w: number; h: number }): void {
  const { ctx, u } = ui;
  const turn = clock * 0.0016;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const at = (p: State): [number, number, number] => {
    const x = (p[0] - 0.55) * 1.35;
    const y = (p[1] - 0.2) * 2.6;
    const z = (p[2] - 8.9) * 0.36;
    const far = -x * s + y * c;
    return [(a.x + a.w / 2 + (x * c + y * s) * a.w * 0.56) * u, (a.y + a.h * 0.54 - z * a.h * 0.62 + far * a.h * 0.17) * u, far];
  };
  ctx.lineWidth = 1.4 * u;
  for (let i = 1; i < trail.length; i++) {
    const p = at(trail[i - 1]!);
    const q = at(trail[i]!);
    ctx.strokeStyle = css(ramp(clamp((trail[i]![2] - 7.4) / 3, 0, 1)), 0.15 + 0.75 * (i / trail.length));
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(q[0], q[1]);
    ctx.stroke();
  }
  for (const [p, colour] of [[twin, C.violet], [now, "#ffffff"]] as const) {
    const [x, y] = at(p);
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(x, y, 5 * u, 0, 7);
    ctx.fill();
  }
}
export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (event.kind !== "down" && !(event.kind === "move" && event.buttons)) return;
  const u = lab.pixelRatio;
  const x = ((event.x / u - box.x) / box.w) * box.mx;
  const y = ((box.y + box.h - event.y / u) / box.h) * box.my;
  if (x < 0 || y < 0 || x > box.mx || y > box.my || lab.params.model === "Three levels") return;
  const p = lab.params as Params;
  start({ model: String(p.model) as Food["model"], rich: num(p, "rich", 1), greed: num(p, "greed", 5), full: num(p, "full", 3), death: num(p, "death", 0.4) }, [x, y]);
}
export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") made = "";
}
