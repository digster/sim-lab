/// <reference path="../../../sdk/web/simlab.d.ts" />
// Evacuation: everyone out, through doors that are never wide enough. People
// are coloured by how hard they are pressed.

import { C, clamp, css, heat, num, type Params, Plane, Ui } from "../shared/kit.ts";
import { Crowd, HURT, type Pillar, room, stand, STEP } from "./crowd.ts";

const DT = 0.005;
let crowd: Crowd;
let made = "";
let owed = 0;
let plane = new Plane(0, 0, 18, 13);
let pillars: Pillar[] = [];
let placed = "";
let held = -1;
let rest = 0;
const past = { t: [] as number[], out: [] as number[] };
/** Times of the runs before, to compare with. */
const runs: { name: string; time: number; hurt: number }[] = [];

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const where = String(params.place);
  const width = num(params, "door", 1.2);
  const wish = num(params, "wish", 1.5);
  const count = Math.round(num(params, "people", 180));
  if (placed !== where + String(params.pillar)) {
    placed = where + String(params.pillar);
    // A pillar before the door, a little to one side of the middle.
    pillars = params.pillar === true ? (where === "Stadium stand" ? [{ x: 26 * 0.31 + 0.25, y: 14.6, r: 0.3 }] : [{ x: 13.6, y: 6.7, r: 0.35 }]) : [];
  }
  const key = JSON.stringify([where, width, count, pillars, params.crush, wish]);
  if (key !== made) {
    made = key;
    const place = where === "Stadium stand" ? stand(width) : room(width, where === "Room, two doors" ? 2 : 1);
    crowd = new Crowd(place, count, pillars, 1 + runs.length);
    crowd.crushes = params.crush === true;
    plane = new Plane(0, 0, place.w, place.h);
    past.t.length = past.out.length = 0;
    rest = 0;
  }
  // Those who were hurt can block the door for good: after half a minute with nobody out, that is that.
  const stuck = crowd.hurt > 0 && crowd.time - (crowd.exits[crowd.exits.length - 1] ?? 0) > 30;
  const done = crowd.out + crowd.hurt >= crowd.n || stuck;
  if (lab.delta > 0 && held < 0) {
    if (done) {
      if (rest === 0) {
        runs.unshift({ name: `${where}, ${wish.toFixed(1)} m/s${pillars.length ? ", pillar" : ""}`, time: crowd.time, hurt: crowd.hurt });
        runs.length = Math.min(runs.length, 4);
      }
      rest += lab.delta;
      if (rest > 4) made = "";
    } else {
      owed += Math.min(lab.delta, 0.05) * num(params, "quick", 2);
      const until = performance.now() + 24;
      while (owed >= DT && performance.now() < until) {
        owed -= DT;
        crowd.step(DT, wish);
      }
      owed = Math.min(owed, 0.05);
      const last = past.t[past.t.length - 1] ?? -1;
      if (crowd.time - last > 0.25) {
        past.t.push(crowd.time);
        past.out.push(crowd.out);
      }
    }
  }

  const ui = Ui.begin(lab);
  const { ctx } = ui;
  const low = 112;
  plane.fit(lab, [6, 6, 6, low + 26]);
  const s = plane.scale;
  const { place } = crowd;
  ctx.fillStyle = "#1a1e27";
  ctx.fillRect(plane.x(1), plane.y(place.h - (where === "Stadium stand" ? 1 : 1)), (where === "Stadium stand" ? place.w - 2 : 14) * s, (place.h - 2) * s);
  if (params.field === true) {
    // Lines of equal distance from the way out.
    for (let j = 0; j < crowd.gh; j++) {
      for (let i = 0; i < crowd.gw; i++) {
        const d = crowd.far[j * crowd.gw + i]!;
        if (!Number.isFinite(d) || d % 1 > 0.25) continue;
        ctx.fillStyle = "rgba(90, 150, 220, 0.35)";
        ctx.fillRect(plane.x((i - 0.5) * STEP), plane.y((j + 0.5) * STEP), STEP * s, STEP * s);
      }
    }
  }
  ctx.lineCap = "round";
  place.walls.forEach((w, i) => {
    const seat = place.name === "stand" && i >= 10;
    ctx.strokeStyle = seat ? "#46566e" : "#8d97aa";
    ctx.lineWidth = (seat ? 0.09 : 0.16) * s;
    ctx.beginPath();
    ctx.moveTo(plane.x(w.ax), plane.y(w.ay));
    ctx.lineTo(plane.x(w.bx), plane.y(w.by));
    ctx.stroke();
  });
  for (const e of place.exits) {
    ctx.strokeStyle = C.green;
    ctx.lineWidth = 0.1 * s;
    ctx.beginPath();
    ctx.moveTo(plane.x(e.ax), plane.y(e.ay));
    ctx.lineTo(plane.x(e.bx), plane.y(e.by));
    ctx.stroke();
  }
  pillars.forEach((p, i) => {
    ctx.fillStyle = i === held ? C.warning : "#8d97aa";
    ctx.beginPath();
    ctx.arc(plane.x(p.x), plane.y(p.y), p.r * s, 0, 7);
    ctx.fill();
  });
  let worst = 0;
  for (let i = 0; i < crowd.n; i++) {
    if (crowd.state[i] === 0) continue;
    const p = crowd.strain[i]!;
    worst = Math.max(worst, p);
    const x = plane.x(crowd.x[i]!);
    const y = plane.y(crowd.y[i]!);
    const r = crowd.r[i]! * s;
    ctx.fillStyle = crowd.state[i] === 2 ? "#5b2430" : css(p < 1 ? [122, 170, 226] : heat(clamp(0.25 + 0.75 * (p / HURT), 0, 1)));
    // Shoulders wider than deep, facing the way they go, and a head.
    const a = Math.atan2(-(crowd.vy[i]!), crowd.vx[i]!);
    ctx.beginPath();
    ctx.ellipse(x, y, r * 0.66, r, a, 0, 7);
    ctx.fill();
    ctx.fillStyle = "rgba(12, 14, 20, 0.55)";
    ctx.beginPath();
    ctx.arc(x, y, r * 0.42, 0, 7);
    ctx.fill();
  }

  const y = ui.h - low - 18;
  const wide = Math.min(214, ui.w * 0.33);
  const recent = crowd.exits.filter((t) => t > crowd.time - 5).length / Math.min(5, Math.max(crowd.time, 0.1));
  ui.panel(10, y, wide, "Evacuation", done ? (stuck ? "the door is blocked" : crowd.hurt ? `over after ${crowd.time.toFixed(0)} s` : `everyone out in ${crowd.time.toFixed(0)} s`) : `${crowd.time.toFixed(0)} s`, [
    ["out", `${crowd.out} of ${crowd.n}`],
    ["leaving now", `${recent.toFixed(1)} a second`],
    worst > HURT ? ["hardest pressed", `${worst.toFixed(0)} N/m`, C.red] : ["hardest pressed", `${worst.toFixed(0)} N/m`],
    ...(crowd.crushes ? ([["hurt", `${crowd.hurt}`, crowd.hurt ? C.red : C.dim]] as [string, string, string][]) : []),
  ]);
  const half = (ui.w - wide - 40) * 0.52;
  ui.chart(wide + 20, y, half, low, { title: "People out", series: [{ name: "", colour: C.green, x: past.t, y: past.out }], x: { min: 0, max: Math.max(30, crowd.time) }, y: { min: 0, max: crowd.n * 1.05 }, unit: "s" });
  ui.panel(wide + 30 + half, y, ui.w - wide - half - 40, "Runs before", runs.length ? "" : "none yet", runs.map((r) => [r.name, `${r.time.toFixed(0)} s${r.hurt ? `, ${r.hurt} hurt` : ""}`]));
  ui.legend(12, 12, [["at ease", "#7aaae2"], ["pressed", css(heat(0.6))], ["crushed", css(heat(0.97))]]);
  ui.hint("click in the room to stand a pillar, drag it about, Shift-click to take it away · R: again");
}
export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (!crowd || event.kind === "wheel") return;
  const [x, y] = plane.at(event.x, event.y);
  if (event.kind === "down") {
    if (x < 1 || y < 1 || x > crowd.place.w - 1 || y > crowd.place.h - 1) return;
    const on = pillars.findIndex((p) => Math.hypot(p.x - x, p.y - y) < p.r + 0.2);
    if (lab.keys.has("ShiftLeft") || lab.keys.has("ShiftRight")) pillars = pillars.filter((_, i) => i !== on);
    else if (on >= 0) held = on;
    else held = pillars.push({ x, y, r: 0.35 }) - 1;
  } else if (event.kind === "up" || event.kind === "leave") held = -1;
  else if (held >= 0) pillars[held] = { ...pillars[held]!, x, y };
}
export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") made = "";
}
