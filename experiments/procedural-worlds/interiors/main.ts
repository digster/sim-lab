/// <reference path="../../../sdk/web/simlab.d.ts" />
// Furnished Flat: a floor plan found by trying, and furniture put in as one
// would solve a sudoku, every room at once.

import { C, num, type Params, Plane, random, Ui } from "../shared/kit.ts";
import { clearings, design, type Place, type Plan, Solver, type Use } from "./flat.ts";

let plan: Plan;
let solvers: Solver[] = [];
let made = "";
let owed = 0;
let again = 0;
let rest = 0;
let plane = new Plane(0, 0, 10, 8);
const FLOORS: Record<Use, string> = { hall: "#c9bda6", living: "#cdb08a", kitchen: "#b9c3c7", bedroom: "#c2a583", bath: "#a9c2c9", study: "#bfa98c" };

function furnish(i: number, seed: number): void {
  const c = clearings(plan, i);
  solvers[i] = new Solver(plan.rooms[i]!, c.doors, c.windows, random(seed));
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const seed = Math.round(num(params, "seed", 1)) + again * 100;
  const key = JSON.stringify([params.bedrooms, params.study, seed]);
  if (key !== made) {
    made = key;
    plan = design(Math.round(num(params, "bedrooms", 2)), params.study === true, seed);
    solvers = [];
    plan.rooms.forEach((_, i) => furnish(i, seed * 31 + i));
    plane = new Plane(-0.6, -0.6, plan.w + 0.6, plan.h + 0.6);
    owed = rest = 0;
  }
  const going = solvers.some((s) => s.state === "going");
  if (lab.delta > 0) {
    if (going) {
      owed += Math.min(lab.delta, 0.05) * num(params, "speed", 3);
      while (owed >= 1) {
        owed--;
        for (const s of solvers) s.step();
      }
    } else if (params.more === true) {
      rest += lab.delta;
      if (rest > 5) again++;
    }
  }
  const ui = Ui.begin(lab);
  const { ctx, u } = ui;
  const side = Math.min(226, ui.w * 0.35);
  plane.fit(lab, [side + 16, 8, 8, 24]);
  const s = plane.scale;
  // The plan's y runs downwards.
  const X = (x: number): number => plane.x(x);
  const Y = (y: number): number => plane.y(plan.h - y);
  const wall = 0.12 * s;
  plan.rooms.forEach((r) => {
    ctx.fillStyle = FLOORS[r.use];
    ctx.fillRect(X(r.x), Y(r.y), r.w * s, r.h * s);
    // Boards, or tiles where it gets wet.
    ctx.strokeStyle = "rgba(70, 50, 30, 0.13)";
    ctx.lineWidth = u * 0.7;
    ctx.beginPath();
    const tiled = r.use === "bath" || r.use === "kitchen";
    const pitch = tiled ? 0.35 : 0.22;
    for (let y = pitch; y < r.h; y += pitch) {
      ctx.moveTo(X(r.x), Y(r.y + y));
      ctx.lineTo(X(r.x + r.w), Y(r.y + y));
    }
    if (tiled) for (let x = pitch; x < r.w; x += pitch) {
      ctx.moveTo(X(r.x + x), Y(r.y));
      ctx.lineTo(X(r.x + x), Y(r.y + r.h));
    }
    ctx.stroke();
  });
  // Places still open for the piece whose turn is next, in every room.
  if (params.places !== false) {
    for (const v of solvers) {
      if (v.state !== "going") continue;
      let next = -1;
      v.pieces.forEach((_, i) => {
        if (v.chosen[i]! < 0 && (next < 0 || v.left[i]! < v.left[next]!)) next = i;
      });
      if (next < 0) continue;
      ctx.fillStyle = v.pieces[next]!.colour;
      ctx.globalAlpha = 0.055;
      v.options[next]!.forEach((o, k) => {
        if (v.open[next]![k]) ctx.fillRect(X(o.x), Y(o.y), o.w * s, o.h * s);
      });
      ctx.globalAlpha = 1;
    }
  }
  for (const v of solvers) {
    v.pieces.forEach((p, i) => {
      if (v.chosen[i]! < 0) return;
      const o = v.options[i]![v.chosen[i]!]!;
      if (params.zones === true) {
        ctx.fillStyle = "rgba(60, 90, 160, 0.14)";
        ctx.fillRect(X(o.zone.x), Y(o.zone.y), o.zone.w * s, o.zone.h * s);
      }
      piece(ui, p.name, p.colour, o, X, Y, s);
    });
  }
  ctx.fillStyle = "#2c313c";
  plan.rooms.forEach((r) => {
    ctx.fillRect(X(r.x) - wall / 2, Y(r.y) - wall / 2, r.w * s + wall, wall);
    ctx.fillRect(X(r.x) - wall / 2, Y(r.y + r.h) - wall / 2, r.w * s + wall, wall);
    ctx.fillRect(X(r.x) - wall / 2, Y(r.y) - wall / 2, wall, r.h * s + wall);
    ctx.fillRect(X(r.x + r.w) - wall / 2, Y(r.y) - wall / 2, wall, r.h * s + wall);
  });
  for (const v of plan.windows) {
    ctx.fillStyle = "#a8d4ee";
    if (v.upright) ctx.fillRect(X(v.x) - wall * 0.4, Y(v.y - v.long / 2), wall * 0.8, v.long * s);
    else ctx.fillRect(X(v.x - v.long / 2), Y(v.y) - wall * 0.4, v.long * s, wall * 0.8);
  }
  for (const d of plan.doors) {
    // The opening, and the leaf standing ajar.
    const into = plan.rooms[d.b >= 0 ? d.b : d.a]!;
    ctx.fillStyle = "#d9cbb2";
    ctx.strokeStyle = "#5b4634";
    ctx.lineWidth = 0.05 * s;
    ctx.beginPath();
    if (d.upright) {
      ctx.fillRect(X(d.x) - wall * 0.6, Y(d.y - 0.42), wall * 1.2, 0.84 * s);
      const way = into.x + into.w / 2 > d.x ? 1 : -1;
      ctx.moveTo(X(d.x), Y(d.y - 0.42));
      ctx.lineTo(X(d.x + way * 0.62), Y(d.y + 0.05));
    } else {
      ctx.fillRect(X(d.x - 0.42), Y(d.y) - wall * 0.6, 0.84 * s, wall * 1.2);
      const way = into.y + into.h / 2 > d.y ? 1 : -1;
      ctx.moveTo(X(d.x - 0.42), Y(d.y));
      ctx.lineTo(X(d.x + 0.05), Y(d.y + way * 0.62));
    }
    ctx.stroke();
  }
  plan.rooms.forEach((r) => {
    const name = `${r.use}, ${(r.w * r.h).toFixed(0)} m²`;
    ui.text(name, (X(r.x) + 7 * u) / u, (Y(r.y + r.h) - 7 * u) / u, { size: 9.5, colour: "#3a3128", bold: true });
  });

  const steps = solvers.reduce((a, v) => a + v.steps, 0);
  const all = solvers.reduce((a, v) => a + v.pieces.length, 0);
  const standing = solvers.reduce((a, v) => a + v.chosen.filter((c) => c >= 0).length, 0);
  const dropped = solvers.flatMap((v) => v.dropped);
  const under = ui.panel(10, 10, side, "Furnished Flat", going ? "furnishing…" : "furnished", [
    ["floor plans tried", plan.tries.toLocaleString("en-GB")],
    ["area", `${(plan.w * plan.h).toFixed(0)} m²`],
    ["pieces standing", `${standing} of ${all}`],
    ["places tried", `${steps}`],
    ["steps taken back", `${solvers.reduce((a, v) => a + v.backs, 0)}`],
    ["no room for", dropped.length ? dropped.slice(0, 2).join(", ") + (dropped.length > 2 ? "…" : "") : "nothing"],
  ]);
  const rules = ["A plan must have", "· daylight in every room but the bath", "· a hall that opens on nearly all", "· no way through a bedroom", "· rooms not much longer than wide", "Furniture must", "· have its back to a wall", "· keep clear of doors, and low at windows", "· have room before it", "· go together: bed and table, sofa and TV"];
  if (ui.h - under > 60 + rules.length * 14) {
    ui.box(10, under + 8, side, rules.length * 14 + 16);
    rules.forEach((t, i) => ui.text(t, 20, under + 26 + i * 14, { size: 10, colour: t.startsWith("·") ? C.dim : C.text, bold: !t.startsWith("·") }));
  }
  ui.hint("click a room: furnish it again · R: another flat");
}
/** A piece of furniture from above, with enough on it to be told by. */
function piece(ui: Ui, name: string, colour: string, o: Place, X: (x: number) => number, Y: (y: number) => number, s: number): void {
  const { ctx, u } = ui;
  ctx.save();
  // Its own space: x along its back, y away from the wall.
  ctx.translate(X(o.x + o.w / 2), Y(o.y + o.h / 2));
  ctx.rotate([-Math.PI / 2, 0, Math.PI / 2, Math.PI][o.side]!);
  const across = o.side % 2 === 0;
  const [w, d] = [(across ? o.h : o.w) * s, (across ? o.w : o.h) * s];
  const [l, t] = [-w / 2, -d / 2];
  const box = (x: number, y: number, a: number, b: number, c: string, r = 0.05): void => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.roundRect(l + x * s, t + y * s, a * s, b * s, r * s);
    ctx.fill();
  };
  ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
  ctx.shadowBlur = 5 * u;
  ctx.shadowOffsetY = 1.5 * u;
  box(0, 0, w / s, d / s, colour);
  ctx.shadowColor = "transparent";
  const [W, D] = [w / s, d / s];
  if (name === "bed") {
    box(0.08, 0.08, W / 2 - 0.12, 0.4, "#f4f1ea");
    box(W / 2 + 0.04, 0.08, W / 2 - 0.12, 0.4, "#f4f1ea");
    box(0, 0.7, W, D - 0.7, "#5f82b5");
  } else if (name === "sofa" || name === "armchair") {
    box(0, 0, W, 0.24, "rgba(0, 0, 0, 0.18)");
    box(0, 0, 0.2, D, "rgba(0, 0, 0, 0.14)");
    box(W - 0.2, 0, 0.2, D, "rgba(0, 0, 0, 0.14)");
  } else if (name === "television") box(0.1, 0.12, W - 0.2, 0.08, "#0d1017");
  else if (name === "table") {
    for (const [x, y] of [[0.15, -0.34], [W - 0.55, -0.34], [0.15, D + 0.02], [W - 0.55, D + 0.02]] as const) if (W > 1.2) box(x, y, 0.4, 0.32, "#8d6b48");
  } else if (name === "worktop") box(W * 0.3, 0.12, 0.6, 0.36, "#9aa3ad");
  else if (name === "cooker") {
    for (const [x, y] of [[0.17, 0.17], [0.43, 0.17], [0.17, 0.43], [0.43, 0.43]] as const) {
      ctx.fillStyle = "#1a1e26";
      ctx.beginPath();
      ctx.arc(l + x * s, t + y * s, 0.09 * s, 0, 7);
      ctx.fill();
    }
  } else if (name === "toilet") box(0.03, 0.2, W - 0.06, D - 0.2, "#dfe5ea", 0.16);
  else if (name === "basin") box(0.08, 0.1, W - 0.16, D - 0.16, "#b7c6cf", 0.12);
  else if (name === "shower") {
    ctx.strokeStyle = "rgba(255, 255, 255, 0.7)";
    ctx.lineWidth = u;
    ctx.beginPath();
    ctx.moveTo(l, t);
    ctx.lineTo(l + w, t + d);
    ctx.moveTo(l + w, t);
    ctx.lineTo(l, t + d);
    ctx.stroke();
  } else if (name === "bookshelf" || name === "wardrobe") {
    for (let x = 0.12; x < W - 0.05; x += name === "bookshelf" ? 0.12 : W / 2) box(x, 0.06, 0.03, D - 0.12, "rgba(0, 0, 0, 0.28)", 0);
  } else if (name === "desk") box(W / 2 - 0.3, 0.1, 0.6, 0.06, "#0d1017");
  ctx.restore();
}
export function pointer(event: LabPointerEvent): void {
  if (!plan || event.kind !== "down") return;
  const [x, y0] = plane.at(event.x, event.y);
  const y = plan.h - y0;
  const i = plan.rooms.findIndex((r) => x > r.x && y > r.y && x < r.x + r.w && y < r.y + r.h);
  if (i >= 0) furnish(i, Math.floor(event.x * 997 + event.y * 13));
}
export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") again++;
}
