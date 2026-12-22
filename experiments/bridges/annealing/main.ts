/// <reference path="../../../sdk/web/simlab.d.ts" />
// Shape Annealing: the bridge designs itself (annealer.ts), a few dozen small
// random changes a frame, while a lorry of the weight it is meant for shows
// where the forces go.

import { length, solve, SPAN, use } from "../shared/bridge.ts";
import { C, num, type Params, Ui } from "../shared/kit.ts";
import { GRAVITY, type Vehicle } from "../shared/traffic.ts";
import { Site } from "../shared/view.ts";
import { Annealer } from "./annealer.ts";

const site = new Site();
let annealer: Annealer;
let built = "";
let at = 0;

function key_(p: Params): string {
  return [p.tonnes, p.room, p.side, p.safety, p.seed, p.slow].join();
}
function start(params: Params): void {
  built = key_(params);
  annealer = new Annealer({ tonnes: num(params, "tonnes", 60), room: num(params, "room", 7), below: String(params.side) === "Below the road", safety: num(params, "safety", 1.5), seed: num(params, "seed", 1), slow: num(params, "slow", 2) });
}

export function setup(lab: Lab): void {
  start(lab.params as Params);
}

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  if (key_(params) !== built) start(params);
  const from = performance.now();
  if (lab.delta > 0) while (!annealer.done && performance.now() - from < 8) annealer.step();
  const shown = annealer.done ? annealer.best : annealer.now;
  const b = shown.bridge;
  at = (at + Math.min(lab.delta, 0.05) * 6) % (SPAN + 8);
  const t = num(params, "tonnes", 60);
  const s = solve(b, [{ x: at, force: (t / 2) * GRAVITY }, { x: at - 3, force: (t / 2) * GRAVITY }]);

  const ui = Ui.begin(lab);
  const low = 128;
  site.bridge = b;
  site.scene(lab, ui, low + 22);
  b.members.forEach((m, i) => {
    const p = b.joints[m.a]!;
    const q = b.joints[m.b]!;
    const f = s?.force[i] ?? 0;
    site.member(ui, m, p.x, p.y, q.x, q.y, use(m, length(b, m), f) * num(params, "safety", 1.5), f > 0);
  });
  b.joints.forEach((j) => site.joint(ui, j.x, j.y, !!j.fy));
  const lorry: Vehicle = { name: "", axles: [[0, t / 2], [3, t / 2]], nose: 1.2, tail: 1.2, tall: 2.6, colour: "#d28e05" };
  site.vehicle(ui, lorry, at - 1.5, 0.62, 0, [[at, 0.62], [at - 3, 0.62]], 1.5);

  const saved = 1 - annealer.best.cost / annealer.start;
  ui.text("Shape Annealing", 12, 20, { size: 13, bold: true });
  ui.text(annealer.done ? "settled: the lightest it found" : `trying shapes: up to ${(annealer.heat * 1000).toFixed(0)} kg worse still has a chance`, 12, 35, { size: 11, colour: C.dim });
  ui.text(`${annealer.best.cost.toFixed(2)} t, ${Math.round(saved * 100)}% lighter than the truss it began as`, ui.w - 12, 20, { size: 12, align: "right", bold: true });
  ui.text(`${annealer.steps.toLocaleString("en-GB")} shapes tried, ${annealer.accepted.toLocaleString("en-GB")} kept`, ui.w - 12, 35, { size: 11, align: "right", colour: C.dim });
  site.legend(ui, 54);
  const h = annealer.history;
  ui.chart(10, ui.h - low - 20, ui.w - 20, low, {
    title: "Steel and joints (tonnes)",
    series: [{ name: "this shape", colour: C.orange, x: h.step, y: h.now, width: 1.2 }, { name: "lightest so far", colour: C.blue, x: h.step, y: h.best }],
    x: { min: 0, max: Math.max(2000, annealer.steps) },
    y: { min: Math.min(annealer.start, ...h.best) * 0.92, max: Math.max(annealer.start * 1.1, ...h.now) },
    unit: "shapes",
  });
  ui.hint("R starts again");
}

export function key(event: LabKeyEvent, lab: Lab): void {
  if (event.kind === "down" && event.code === "KeyR") start(lab.params as Params);
}
