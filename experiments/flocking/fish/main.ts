/// <reference path="../../../sdk/web/simlab.d.ts" />
// Schooling: fish from above, with three rings round each. Widen the middle
// ring and a loose ball becomes a mill, and the mill a school on the move.

import { C, clamp, lerp, num, type Params, random, Ui } from "../shared/kit.ts";
import { School, type Zones } from "./school.ts";

let school: School;
let made = "";
let owed = 0;
let eye: [number, number] = [0, 0];
let scale = 9;
let hand: { x: number; y: number } | null = null;
const past = { t: [] as number[], one: [] as number[], round: [] as number[] };
/** Where the school has been as the ring was turned: its state against the ring's width. */
const path: { a: number; one: number; round: number }[] = [];
const specks = ((): { x: number; y: number; r: number }[] => {
  const rand = random(4);
  return Array.from({ length: 160 }, () => ({ x: rand(), y: rand(), r: 0.4 + rand() * 1.3 }));
})();

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const n = Math.round(num(params, "fish", 250));
  if (String(n) !== made) {
    made = String(n);
    school = new School(n, 1);
    eye = [0, 0];
    past.t.length = past.one.length = past.round.length = path.length = 0;
  }
  const z: Zones = { apart: 1, along: num(params, "along", 2), together: num(params, "together", 12), blind: num(params, "blind", 90), turn: num(params, "turn", 120), noise: num(params, "noise", 0.05), speed: 3 };
  const u = lab.pixelRatio;
  const side = 236;
  const [w, h] = [lab.width / u, lab.height / u];
  const cx = (w - side) / 2;
  const cy = h / 2;
  if (hand) school.shark = { x: eye[0] + (hand.x / u - cx) / scale, y: eye[1] + (hand.y / u - cy) / scale, r: 9 };
  else school.shark = null;
  const DT = 0.05;
  owed += Math.min(lab.delta, 0.05) * num(params, "quick", 2);
  const until = performance.now() + 22;
  while (owed >= DT && performance.now() < until) {
    owed -= DT;
    school.step(DT, z);
    if (Math.floor(school.time) !== Math.floor(school.time - DT)) {
      const o = school.order();
      past.t.push(school.time);
      past.one.push(o.one);
      past.round.push(o.round);
      path.push({ a: z.along, ...o });
      if (path.length > 400) path.shift();
      if (past.t.length > 240) for (const k of ["t", "one", "round"] as const) past[k].shift();
    }
  }
  owed = Math.min(owed, 3 * DT);
  // The camera keeps the school in sight.
  const [mx, my] = school.middle();
  let far = 0;
  for (let i = 0; i < n; i++) far += Math.hypot(school.x[i]! - mx, school.y[i]! - my) / n;
  const ease = 1 - Math.exp(-lab.delta * 2);
  eye = [lerp(eye[0], mx, ease), lerp(eye[1], my, ease)];
  scale = lerp(scale, clamp(Math.min(cx, cy) / (far * 2 + 3), 3, 16), ease);

  const ui = Ui.begin(lab, "#0b2230");
  const { ctx } = ui;
  // Motes in the water, to tell a school that swims from one that stays.
  ctx.fillStyle = "rgba(150, 200, 215, 0.22)";
  const tile = 40;
  for (const s of specks) {
    const k = tile * scale;
    const x0 = (((s.x * tile - eye[0]) * scale + cx) % k + k) % k;
    const y0 = (((s.y * tile - eye[1]) * scale + cy) % k + k) % k;
    for (let x = x0; x < w; x += k) for (let y = y0; y < h; y += k) ctx.fillRect(x * u, y * u, s.r * u, s.r * u);
  }
  const chosen = params.rings !== false ? 0 : -1;
  const by = String(params.colour);
  const long = scale * 0.55 * u;
  for (let i = 0; i < n; i++) {
    const x = ((school.x[i]! - eye[0]) * scale + cx) * u;
    const y = ((school.y[i]! - eye[1]) * scale + cy) * u;
    const d = school.dir[i]!;
    // The body as a bent line with a fat front, the tail beating.
    const beat = Math.sin(school.time * 14 + i) * 0.22 - school.bend[i]! * 0.22;
    const [c, s] = [Math.cos(d), Math.sin(d)];
    const [tc, ts] = [Math.cos(d + beat), Math.sin(d + beat)];
    if (by === "Heading") ctx.fillStyle = `hsl(${(((d * 180) / Math.PI) % 360 + 360) % 360} 70% 68%)`;
    else {
      // Silver: brighter when the light from the top left falls on the flank.
      const l = 58 + 30 * Math.abs(Math.sin(d + 0.8));
      ctx.fillStyle = `hsl(196 22% ${l}%)`;
    }
    ctx.beginPath();
    ctx.moveTo(x + c * long, y + s * long);
    ctx.quadraticCurveTo(x + (0.35 * c - 0.42 * s) * long, y + (0.35 * s + 0.42 * c) * long, x - tc * long * 0.75, y - ts * long * 0.75);
    ctx.lineTo(x - (tc * 1.2 - ts * 0.28) * long, y - (ts * 1.2 + tc * 0.28) * long);
    ctx.lineTo(x - (tc * 1.2 + ts * 0.28) * long, y - (ts * 1.2 - tc * 0.28) * long);
    ctx.lineTo(x - tc * long * 0.75, y - ts * long * 0.75);
    ctx.quadraticCurveTo(x + (0.35 * c + 0.42 * s) * long, y + (0.35 * s - 0.42 * c) * long, x + c * long, y + s * long);
    ctx.fill();
    if (i === chosen) {
      const cone = Math.PI - ((z.blind / 2) * Math.PI) / 180;
      for (const [r, colour] of [[z.apart, C.red], [z.apart + z.along, C.yellow], [z.apart + z.along + z.together, C.blue]] as const) {
        ctx.strokeStyle = colour;
        ctx.lineWidth = 1.2 * u;
        ctx.beginPath();
        if (r === z.apart) ctx.arc(x, y, r * scale * u, 0, 7);
        else ctx.arc(x, y, r * scale * u, d - cone, d + cone);
        ctx.stroke();
      }
    }
  }
  if (school.shark && hand) {
    const g = ctx.createRadialGradient(hand.x, hand.y, 0, hand.x, hand.y, 9 * scale * u);
    g.addColorStop(0, "rgba(255, 90, 60, 0.35)");
    g.addColorStop(1, "rgba(255, 90, 60, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(hand.x - 9 * scale * u, hand.y - 9 * scale * u, 18 * scale * u, 18 * scale * u);
  }

  const o = school.order();
  const is = o.one > 0.55 ? "a school, swimming as one" : o.round > 0.5 ? "a mill, turning round nothing" : "a loose ball, going nowhere";
  const left = ui.w - side - 10;
  const under = ui.panel(left, 10, side, "Schooling", is, [
    ["fish", `${n}`],
    ["swimming one way", `${(o.one * 100).toFixed(0)}%`],
    ["going round", `${(o.round * 100).toFixed(0)}%`],
  ]);
  const room = (ui.h - under - 44) / 2;
  ui.chart(left, under + 8, side, room, {
    title: "Over time",
    series: [{ name: "one way", colour: C.orange, x: past.t, y: past.one }, { name: "round", colour: C.aqua, x: past.t, y: past.round }],
    x: { min: past.t[0] ?? 0, max: Math.max((past.t[0] ?? 0) + 60, school.time) },
    y: { min: 0, max: 1 },
    unit: "s",
  });
  ui.chart(left, under + 14 + room, side, room, {
    title: "By the middle ring's width",
    series: [
      { name: "one way", colour: C.orange, x: path.map((p) => p.a), y: path.map((p) => p.one), dots: true },
      { name: "round", colour: C.aqua, x: path.map((p) => p.a), y: path.map((p) => p.round), dots: true },
    ],
    x: { min: 0, max: 10 },
    y: { min: 0, max: 1 },
    unit: "lengths",
  });
  if (chosen === 0) ui.legend(12, 14, [["turn away", C.red], ["swim alike", C.yellow], ["go nearer", C.blue]]);
  ui.hint("press in the water to frighten them · R: from the start");
}
export function pointer(event: LabPointerEvent): void {
  if (event.kind === "down" || (event.kind === "move" && hand)) hand = { x: event.x, y: event.y };
  else if (event.kind !== "wheel") hand = null;
}
export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") made = "";
}
