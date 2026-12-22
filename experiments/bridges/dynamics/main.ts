/// <reference path="../../../sdk/web/simlab.d.ts" />
// Bridge in Motion: joints as weights, members as stiff springs, and vehicles
// that roll on sprung wheels, all moved 8,000 times a second
// (../shared/fall.ts). The bridge bounces, bumps taken at the
// wrong speed shake it harder each time, and when a member snaps its load arrives at the neighbours
// with a jolt.

import { solve, SPAN } from "../shared/bridge.ts";
import { STEP, Truck, WATER, World } from "../shared/fall.ts";
import { C, num, type Params, Ui } from "../shared/kit.ts";
import { reach, tonnes, VEHICLES } from "../shared/traffic.ts";
import { Site } from "../shared/view.ts";

const site = new Site();
let world: World;
let vehicle = 0;
let since = 0;
let crossed = -1;
let over = 0;
let middle = 0;
/** The middle of the road's height over time (mm), against the still answer. */
let trace: { t: number[]; y: number[]; still: number } = { t: [], y: [], still: 0 };

function build(): void {
  const b = site.bridge;
  const s = solve(b, []);
  world = new World(b, s?.moved);
  world.first = b.joints.findIndex((j) => j.x === 0 && j.y === 0);
  world.last = b.joints.findIndex((j) => j.x === SPAN && j.y === 0);
  middle = b.joints.findIndex((j) => j.y === 0 && Math.abs(j.x - SPAN / 2) < 1.6);
  // A bridge that cannot balance starts from its drawing and falls at once.
  if (s) world.settle(0.8);
  vehicle = 0;
  since = 0;
  crossed = -1;
  over = 0;
  trace = { t: [], y: [], still: world.x[middle * 2 + 1]! };
}

export function setup(lab: Lab): void {
  site.sync(lab.params as Params);
  build();
}

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  if (site.sync(params)) build();
  const speed = num(params, "speed", 9);
  const slow = num(params, "slow", 1);
  const dt = Math.min(lab.delta, 0.034) / (world.broken.length ? Math.max(slow, num(params, "replay", 2)) : slow);
  world.bumps = num(params, "bumps", 0) / 1000;
  since += dt;
  const v = VEHICLES[vehicle]!;
  if (world.trucks.length === 0 && since > 0.5 && over === 0) world.trucks.push(new Truck(v, -2, speed));
  const started = performance.now();
  for (let t = 0; t < dt; t += STEP) {
    world.step(speed);
    if (performance.now() - started > 15) break;
  }
  trace.t.push(world.time);
  trace.y.push((world.x[middle * 2 + 1]! - trace.still) * 1000);
  while (trace.t.length && trace.t[0]! < world.time - 8) {
    trace.t.shift();
    trace.y.shift();
  }
  const truck = world.trucks[0];
  if (truck && truck.x > SPAN + reach(v) + 4 && over === 0) {
    crossed = vehicle;
    world.trucks = [];
    since = 0;
    if (params.convoy !== false) vehicle = (vehicle + 1) % VEHICLES.length;
  }
  if (world.broken.length && truck && (truck.y < WATER + 2 || since > 14)) over += dt;
  if (world.broken.length && !truck) over += dt;
  if (over > 3) build();

  const ui = Ui.begin(lab);
  const low = 128;
  site.scene(lab, ui, low + 22);
  for (const q of world.bars) {
    const load = q.force >= 0 ? q.force / q.pull : -q.force / q.push;
    site.member(ui, { kind: q.kind, area: q.area }, world.x[q.a * 2]!, world.x[q.a * 2 + 1]!, world.x[q.b * 2]!, world.x[q.b * 2 + 1]!, load, q.force > 0, q.loose);
  }
  site.bridge.joints.forEach((j, i) => {
    if (site.bridge.members.some((m) => m.a === i || m.b === i)) site.joint(ui, world.x[i * 2]!, world.x[i * 2 + 1]!, !!j.fy);
  });
  for (const t of world.trucks) site.vehicle(ui, t.v, t.x, t.y, t.t, t.v.axles.map((_, i) => t.wheel(i)), t.middle);
  // Water over what has sunk.
  ui.ctx.fillStyle = "rgba(29, 58, 85, 0.6)";
  ui.ctx.fillRect(site.plane.x(1.6), site.plane.y(WATER), site.plane.x(SPAN - 1.6) - site.plane.x(1.6), lab.height);
  site.sketch(ui);

  let worst = 0;
  for (const q of world.bars) if (!q.loose) worst = Math.max(worst, q.force >= 0 ? q.force / q.pull : -q.force / q.push);
  const push = truck ? truck.press.reduce((a, b) => a + b, 0) / (tonnes(truck.v) * 9.81) : 0;
  ui.text("Bridge in Motion", 12, 20, { size: 13, bold: true });
  ui.text(world.broken.length ? `${world.broken.length} members broken in ${((world.broken[world.broken.length - 1]!.time - world.broken[0]!.time) * 1000).toFixed(0)} ms` : `hardest worked: ${Math.round(worst * 100)}% of what breaks it`, 12, 35, { size: 11, colour: world.broken.length ? C.warning : C.dim });
  ui.text(`${v.name.toLowerCase()}, ${tonnes(v).toFixed(1)} t at ${Math.round(speed * 3.6)} km/h`, ui.w - 12, 20, { size: 12, align: "right", bold: true });
  ui.text(`${push > 0.05 ? `pressing with ${push.toFixed(2)} of its weight · ` : ""}${crossed >= 0 ? `carried the ${VEHICLES[crossed]!.name.toLowerCase()}` : "nothing across yet"}`, ui.w - 12, 35, { size: 11, align: "right", colour: C.dim });
  site.legend(ui, 54);
  const lo = Math.min(-20, ...trace.y.map((y) => Math.max(y, -400)));
  ui.chart(10, ui.h - low - 20, ui.w - 20, low, {
    title: "The middle of the road, up and down (mm)",
    series: [{ name: "", colour: C.blue, x: trace.t, y: trace.y }],
    x: { min: Math.max(0, world.time - 8), max: Math.max(8, world.time) },
    y: { min: lo * 1.1, max: 15 },
    unit: "s",
  });
  ui.hint("drag from a joint to add a member (hold C for a cable) · Shift-click removes one, traffic or not · R rebuilds it");
}

export function pointer(event: LabPointerEvent, lab: Lab): void {
  const cut = event.kind === "down" && (lab.keys.has("ShiftLeft") || lab.keys.has("ShiftRight"));
  if (cut) {
    // Sabotage: a member taken out of the standing bridge, not a new bridge without it.
    const before = site.bridge.members.length;
    const members = [...site.bridge.members];
    if (site.pointer(event, lab, 0) && site.bridge.members.length < before) {
      const gone = members.findIndex((m) => !site.bridge.members.includes(m));
      const bar = world.bars.find((q) => q.member === gone && !q.loose);
      site.bridge.members = members;
      if (bar) bar.pull = bar.push = 0;
    }
    return;
  }
  if (site.pointer(event, lab, num(lab.params as Params, "steel", 40))) build();
}
export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") site.reset();
}
