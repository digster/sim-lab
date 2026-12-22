/// <reference path="../../../sdk/web/simlab.d.ts" />
// Ant Colony Optimisation: towns to be joined in one round trip, and made-up
// ants whose scent, brighter where good trips went, slowly draws one.

import { C, num, type Params, Plane, random, Ui } from "../shared/kit.ts";
import { Ants, type Method, nearest, Towns, untangle } from "./aco.ts";

let ants: Ants;
let made = "";
let owed = 0;
let drag = -1;
/** Lengths of two plain ways, to compare with. */
let plain = { nearest: 0, untangled: 0 };
const past = { t: [] as number[], best: [] as number[], latest: [] as number[] };
const plane = new Plane(0, 0, 1.3, 1);

const LAYOUTS: Record<string, (n: number, rand: () => number) => [number[], number[]]> = {
  "Scattered": (n, rand) => {
    const x: number[] = [];
    const y: number[] = [];
    for (let k = 0; x.length < n && k < 20000; k++) {
      const [a, b] = [0.04 + 1.22 * rand(), 0.04 + 0.92 * rand()];
      if (x.every((v, i) => Math.hypot(v - a, y[i]! - b) > 0.5 / Math.sqrt(n))) {
        x.push(a);
        y.push(b);
      }
    }
    return [x, y];
  },
  "In clusters": (n, rand) => {
    const at = Array.from({ length: 7 }, () => [0.15 + rand(), 0.15 + 0.7 * rand()] as const);
    const p = Array.from({ length: n }, (_, i) => {
      const c = at[i % 7]!;
      const a = rand() * 6.283;
      const r = 0.1 * Math.sqrt(rand());
      return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)] as const;
    });
    return [p.map((q) => q[0]), p.map((q) => q[1])];
  },
  "Two rings": (n) => {
    const inner = Math.floor(n * 0.36);
    const p = Array.from({ length: n }, (_, i) => {
      const [k, of, r] = i < inner ? [i, inner, 0.2] : [i - inner, n - inner, 0.44];
      const a = (k / of) * 6.2832;
      return [0.65 + r * Math.cos(a), 0.5 + r * Math.sin(a)] as const;
    });
    return [p.map((q) => q[0]), p.map((q) => q[1])];
  },
};
const method = (p: Params): Method => ({ ants: Math.round(num(p, "ants", 20)), scent: num(p, "scent", 1), nearness: num(p, "nearness", 2.5), fades: num(p, "fades", 5) / 100, untangle: p.untangle === true });

function begin(x: number[], y: number[], params: Params): void {
  const towns = new Towns(x, y);
  ants = new Ants(towns, method(params), 1);
  const n = nearest(towns);
  plain = { nearest: towns.length(n), untangled: towns.length(untangle(towns, n)) };
  past.t.length = past.best.length = past.latest.length = 0;
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const key = JSON.stringify([params.towns, params.layout]);
  if (key !== made) {
    made = key;
    begin(...(LAYOUTS[String(params.layout)] ?? LAYOUTS.Scattered!)(Math.round(num(params, "towns", 60)), random(12)), params);
  }
  ants.method = method(params);
  if (lab.delta > 0 && drag < 0) {
    owed += Math.min(lab.delta, 0.05) * num(params, "rounds", 20);
    const until = performance.now() + 24;
    while (owed >= 1 && performance.now() < until) {
      owed--;
      ants.go();
      past.t.push(ants.round);
      past.best.push(ants.length);
      past.latest.push(ants.latestLength);
      if (past.t.length > 1200) for (const k of ["t", "best", "latest"] as const) past[k] = past[k].filter((_, i) => i % 2 === 0);
    }
    owed = Math.min(owed, 3);
  }

  const ui = Ui.begin(lab);
  const { ctx, u } = ui;
  const side = Math.min(240, ui.w * 0.38);
  plane.fit(lab, [8, 8, side + 18, 26]);
  const { towns: t } = ants;
  const n = t.n;
  // Scent on every way, against the strongest there may be.
  const top = ants.top();
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const s = ants.scent[i * n + j]! / top;
      if (s < 0.02) continue;
      ctx.strokeStyle = `rgba(240, 145, 55, ${Math.min(0.9, s * 0.8)})`;
      ctx.lineWidth = (0.6 + 5 * s) * u;
      ctx.beginPath();
      ctx.moveTo(plane.x(t.x[i]!), plane.y(t.y[i]!));
      ctx.lineTo(plane.x(t.x[j]!), plane.y(t.y[j]!));
      ctx.stroke();
    }
  }
  const trace = (trip: number[], colour: string, wide: number): void => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = wide * u;
    ctx.beginPath();
    trip.forEach((c, i) => (i ? ctx.lineTo(plane.x(t.x[c]!), plane.y(t.y[c]!)) : ctx.moveTo(plane.x(t.x[c]!), plane.y(t.y[c]!))));
    ctx.closePath();
    ctx.stroke();
  };
  if (params.latest === true && ants.latest.length === n) trace(ants.latest, "rgba(120, 175, 255, 0.6)", 1);
  if (params.best !== false) trace(ants.best, "#ffffff", 1.6);
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = i === drag ? C.warning : "#e8edf6";
    ctx.beginPath();
    ctx.arc(plane.x(t.x[i]!), plane.y(t.y[i]!), 3.6 * u, 0, 7);
    ctx.fill();
  }

  const left = ui.w - side - 8;
  const over = (l: number): string => `${l.toFixed(3)}${ants.length > 0 ? `  (${l >= ants.length ? "+" : ""}${((l / ants.length - 1) * 100).toFixed(1)}%)` : ""}`;
  const under = ui.panel(left, 8, side, "Ant Colony Optimisation", `${n} towns, round ${ants.round}`, [
    ["best trip so far", ants.length.toFixed(3)],
    ["always to the nearest", over(plain.nearest)],
    ["that, untangled", over(plain.untangled)],
    ["rounds since it got better", `${ants.stale}`],
  ]);
  ui.chart(left, under + 8, side, Math.min(230, ui.h - under - 38), {
    title: "Length of the trip",
    series: [
      { name: "this round's best", colour: C.blue, x: past.t, y: past.latest, width: 1 },
      { name: "best so far", colour: C.orange, x: past.t, y: past.best },
    ],
    x: { min: past.t[0] ?? 0, max: Math.max(50, ants.round) },
    y: { min: ants.length * 0.97, max: Math.max(plain.nearest, ...past.latest) * 1.02 },
    unit: "rounds",
  });
  ui.hint("drag a town · click to add one · R: forget all scent");
}
export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (!ants || event.kind === "wheel") return;
  const [x, y] = plane.at(event.x, event.y);
  const { towns: t } = ants;
  if (event.kind === "down") {
    if (x < 0 || y < 0 || x > 1.3 || y > 1) return;
    let [near, far] = [-1, 0.035];
    for (let i = 0; i < t.n; i++) {
      const d = Math.hypot(t.x[i]! - x, t.y[i]! - y);
      if (d < far) [near, far] = [i, d];
    }
    if (near >= 0) drag = near;
    else begin([...t.x, x], [...t.y, y], lab.params as Params);
  } else if (event.kind === "up" || event.kind === "leave") {
    if (drag >= 0) begin(t.x, t.y, lab.params as Params);
    drag = -1;
  } else if (drag >= 0) {
    t.x[drag] = Math.min(1.3, Math.max(0, x));
    t.y[drag] = Math.min(1, Math.max(0, y));
  }
}
export function key(event: LabKeyEvent, lab: Lab): void {
  if (event.kind === "down" && event.code === "KeyR" && ants) begin(ants.towns.x, ants.towns.y, lab.params as Params);
}
