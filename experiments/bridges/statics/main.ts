/// <reference path="../../../sdk/web/simlab.d.ts" />
// Forces at Rest: at every moment the bridge is in balance, and the balance is
// worked out afresh (the stiffness method, ../shared/bridge.ts) as the
// vehicles creep across. A member past its strength is taken out, the rest
// must carry on without it, and one failure can bring the next. When nothing
// balances any more, what is left is let fall.

import { length, type Solved, solve, SPAN, use } from "../shared/bridge.ts";
import { STEP, World } from "../shared/fall.ts";
import { C, num, type Params, Ui } from "../shared/kit.ts";
import { GRAVITY, reach, tonnes, VEHICLES } from "../shared/traffic.ts";
import { Site } from "../shared/view.ts";

const site = new Site();
let vehicle = 0;
let front = 0;
let solved: Solved | null = null;
/** Members that have failed, in order, and how long ago the last one went (s). */
let failed: { member: number; pulled: boolean }[] = [];
let since = 0;
let falling: World | null = null;
let after = 0;
let crossed = -1;
/** The hardest-worked member's use as the vehicle crosses: place of the front axle, and use. */
let trace: { x: number[]; y: number[] } = { x: [], y: [] };
let last: { x: number[]; y: number[]; name: string } | null = null;

function restart(all: boolean): void {
  if (all) {
    vehicle = 0;
    crossed = -1;
    last = null;
  }
  front = 0;
  failed = [];
  falling = null;
  after = 0;
  since = 0;
  trace = { x: [], y: [] };
}

export function setup(): void {
  restart(true);
}

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  if (site.sync(params)) restart(true);
  const b = site.bridge;
  const rigid = String(params.joints) === "Welded";
  const v = VEHICLES[vehicle]!;
  const dt = Math.min(lab.delta, 0.05);
  const gone = new Set(failed.map((f) => f.member));
  const loads = v.axles.map(([d, t]) => ({ x: front - d, force: t * GRAVITY }));
  const alive = { joints: b.joints, members: b.members.filter((_, i) => !gone.has(i)) };
  const index = b.members.map((_, i) => i).filter((i) => !gone.has(i));
  let worst = 0;
  let which = -1;
  if (!falling) {
    solved = solve(alive, loads, rigid);
    since += dt;
    if (!solved) {
      falling = new World(alive);
      falling.first = b.joints.findIndex((j) => j.x === 0 && j.y === 0);
      falling.last = b.joints.findIndex((j) => j.x === SPAN && j.y === 0);
    } else {
      const s = solved;
      alive.members.forEach((m, k) => {
        const L = length(alive, m);
        // A welded member also bends: the outer fibre's share, for a tube, is about M over 0.33 A^1.5 of its yield.
        const bend = rigid ? (s.moment[k]! * 100) / (0.33 * m.area ** 1.5 * 25 * (m.kind === "deck" ? 3 : 1)) : 0;
        const w = use(m, L, s.force[k]!) + bend;
        if (w > worst) {
          worst = w;
          which = index[k]!;
        }
      });
      if (worst > 1) {
        // One goes every so often, so that the eye can follow the cascade.
        if (since > 0.35) {
          failed.push({ member: which, pulled: s.force[index.indexOf(which)]! > 0 });
          since = 0;
        }
      } else if (since > 0.3) {
        front += num(params, "speed", 6) * dt;
        trace.x.push(front);
        trace.y.push(worst * 100);
      }
      if (front > SPAN + reach(v) + 3) {
        crossed = vehicle;
        last = { ...trace, name: v.name };
        const again = params.convoy === false ? vehicle : Math.min(vehicle + 1, VEHICLES.length - 1);
        const stop = again === vehicle && params.convoy !== false;
        vehicle = stop ? 0 : again;
        front = 0;
        trace = { x: [], y: [] };
      }
    }
  } else {
    // No balance left: the pieces move.
    after += dt;
    for (let t = 0; t < dt; t += STEP) falling.step(0);
    if (after > 4.5) restart(true);
  }

  const ui = Ui.begin(lab);
  const low = 128;
  site.scene(lab, ui, low + 22);
  const magnify = num(params, "magnify", 30);
  const at = (i: number): [number, number] => {
    if (falling) return [falling.x[i * 2]!, falling.x[i * 2 + 1]!];
    const j = b.joints[i]!;
    return solved ? [j.x + solved.moved[i * 2]! * magnify, j.y + solved.moved[i * 2 + 1]! * magnify] : [j.x, j.y];
  };
  if (falling) {
    for (const q of falling.bars) site.member(ui, q, falling.x[q.a * 2]!, falling.x[q.a * 2 + 1]!, falling.x[q.b * 2]!, falling.x[q.b * 2 + 1]!, 0, false, true);
  } else if (solved) {
    alive.members.forEach((m, k) => {
      const f = solved!.force[k]!;
      site.member(ui, m, ...at(m.a), ...at(m.b), use(m, length(alive, m), f), f > 0);
    });
    for (const f of failed) {
      const m = b.members[f.member]!;
      ui.ctx.setLineDash([4 * ui.u, 5 * ui.u]);
      site.member(ui, { ...m, kind: "steel", area: 1 }, ...at(m.a), ...at(m.b), 0, false, true);
      ui.ctx.setLineDash([]);
    }
  }
  b.joints.forEach((j, i) => {
    if (b.members.some((m) => m.a === i || m.b === i) || j.fy) site.joint(ui, ...at(i), !!j.fy);
  });
  if (!falling) {
    const road = (x: number): number => {
      for (const m of b.members) {
        if (m.kind !== "deck") continue;
        const [xa, ya] = at(m.a);
        const [xb, yb] = at(m.b);
        if (x >= Math.min(xa, xb) && x <= Math.max(xa, xb)) return ya + ((x - xa) / (xb - xa)) * (yb - ya);
      }
      return 0;
    };
    const hubs = v.axles.map(([d]) => [front - d, road(front - d) + 0.62] as [number, number]);
    const middle = reach(v) / 2;
    const [a, z] = [hubs[0]!, hubs[hubs.length - 1]!];
    site.vehicle(ui, v, front - middle, (a[1] + z[1]) / 2, Math.atan2(a[1] - z[1], a[0] - z[0]), hubs, middle);
  }
  site.sketch(ui);

  const heavy = b.members.reduce((a, m) => a + length(b, m) * m.area * 0.0077, 0) / GRAVITY;
  const w = b.members[which];
  ui.text("Forces at Rest", 12, 20, { size: 13, bold: true });
  ui.text(falling ? "nothing balances any more: it falls" : failed.length ? `${failed.length} member${failed.length > 1 ? "s" : ""} failed: ${failed.map((f) => (f.pulled ? "pulled apart" : "buckled")).slice(-3).join(", ")}` : w ? `hardest worked: ${Math.round(worst * 100)}% of what breaks it, ${solved!.force[index.indexOf(which)]! > 0 ? "pulled" : "pushed"}` : "", 12, 35, { size: 11, colour: failed.length || falling ? C.warning : C.dim });
  ui.text(`${v.name.toLowerCase()}, ${tonnes(v).toFixed(1)} t`, ui.w - 12, 20, { size: 12, align: "right", bold: true });
  ui.text(`${heavy.toFixed(1)} t of steel · ${crossed >= 0 ? `carried the ${VEHICLES[crossed]!.name.toLowerCase()}` : "nothing across yet"}`, ui.w - 12, 35, { size: 11, align: "right", colour: C.dim });
  site.legend(ui, 54);
  const series = [{ name: v.name.toLowerCase(), colour: C.blue, x: trace.x, y: trace.y }];
  if (last) series.push({ name: `${last.name.toLowerCase()}, before`, colour: C.orange, x: last.x, y: last.y });
  ui.chart(10, ui.h - low - 20, ui.w - 20, low, {
    title: "The hardest-worked member (% of what breaks it), by where the front axle is",
    series,
    x: { min: 0, max: SPAN + 14 },
    y: { min: 0, max: 120 },
    unit: "m",
    limits: [{ y: 100, name: "breaks" }],
  });
  ui.hint("drag from a joint to add a member (hold C for a cable) · Shift-click removes one · R rebuilds it");
}

export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (site.pointer(event, lab, num(lab.params as Params, "steel", 40))) restart(true);
}
export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") site.reset();
}
