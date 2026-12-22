/// <reference path="../../../sdk/web/simlab.d.ts" />
// Space Colonisation: a crown's worth of points, and a tree that grows until
// it has reached them all.

import { num, type Params, Ui } from "../shared/kit.ts";
import { BARK, type Colour, daylight, footer, Plants, stand, TWIG } from "../shared/stage.ts";
import { dotAt, type V3, type View3 } from "../shared/view3.ts";
import { Colony, type Space } from "./colonise.ts";

let view: View3;
const plants = new Plants();
let colony: Colony;
let made = "";
let owed = 0;
let zoomed = 1;
let again = 0;
let built = "";
let dots = new Float32Array(0);
let took = 0;

export function setup(lab: Lab): void {
  view = daylight(lab, 6);
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const flat = params.shape === "A leaf (flat)";
  const space: Space = {
    shape: String(params.shape) as Space["shape"],
    points: Math.round(num(params, "points", 1400)),
    step: num(params, "step", 0.05),
    kill: num(params, "kill", 2.5) * num(params, "step", 0.05),
    sight: num(params, "sight", 0.6),
    droop: num(params, "droop", 0),
    trunk: flat ? 0.25 : num(params, "trunk", 1),
  };
  const key = JSON.stringify(space) + again;
  if (key !== made) {
    made = key;
    colony = new Colony(space, 1 + again);
    owed = 0;
    took = 0;
  }
  if (!colony.done) {
    owed += lab.delta * num(params, "speed", 20);
    const until = performance.now() + 20;
    while (owed >= 1 && !colony.done && performance.now() < until) {
      owed--;
      const from = performance.now();
      colony.grow();
      took += performance.now() - from;
    }
    owed = Math.min(owed, 2);
  }
  const shape = JSON.stringify([key, colony.round, params.pipe, params.leaves, params.dots, colony.x.length]);
  if (shape !== built) {
    built = shape;
    plants.clear();
    const { x, y, z, parent, children } = colony;
    const r = colony.thickness(flat ? 0.0035 : 0.004, num(params, "pipe", 2.2));
    for (let i = 1; i < x.length; i++) {
      const p = parent[i]!;
      const t = Math.min(1, r[i]! / 0.018);
      const c: Colour = flat ? [0.5, 0.62, 0.25] : [TWIG[0] + (BARK[0] - TWIG[0]) * t, TWIG[1] + (BARK[1] - TWIG[1]) * t, TWIG[2] + (BARK[2] - TWIG[2]) * t];
      plants.rod(x[p]!, y[p]!, z[p]!, x[i]!, y[i]!, z[i]!, r[i]!, c);
      if (params.leaves === false || flat || r[i]! > 0.0085) continue;
      // Two or so leaves on every twig near its end.
      for (let k = 0; k < (children[i] ? 1 : 3); k++) {
        const a = i * 2.4 + k * 2.1;
        const d: V3 = [x[i]! - x[p]! + 0.05 * Math.cos(a), y[i]! - y[p]! + 0.015, z[i]! - z[p]! + 0.05 * Math.sin(a)];
        const q = 0.75 + 0.5 * (((i * 7919 + k * 131) % 101) / 101);
        plants.leaf([x[i]!, y[i]!, z[i]!], d, [0.2, 1, 0.1], 0.1, [0.25 * q, 0.47 * q, 0.15 * q]);
      }
    }
    const p = colony.points;
    if (dots.length < (p.length / 3) * 16) dots = new Float32Array((p.length / 3) * 16);
    for (let k = 0; k < p.length; k += 3) dotAt(dots, k / 3, [p[k]!, p[k + 1]!, p[k + 2]!], 0.011, [0.95, 0.5, 0.2]);
    // The points count as part of the picture until they are gone.
    if (p.length) {
      plants.high[1] = Math.max(plants.high[1], space.trunk + 2.1);
      plants.low[0] = Math.min(plants.low[0], -1);
      plants.high[0] = Math.max(plants.high[0], 1);
    }
  }
  if (params.turn !== false) view.camera.yaw += lab.delta * (flat ? 0 : 9);
  stand(view, plants, 1 - Math.exp(-lab.delta * 3), zoomed);
  view.begin(lab);
  view.floor(0, [0.4, 0.42, 0.34]);
  plants.draw(view);
  if (params.dots !== false) view.instances("ball", dots, colony.points.length / 3, { glow: 0.6, shadow: false });
  view.end(lab);
  view.overlay(lab, (ctx) => {
    const ui = new Ui(ctx, lab);
    ui.panel(10, 10, 236, "Space Colonisation", colony.done ? `grown in ${colony.round} rounds, ${took.toFixed(0)} ms` : `round ${colony.round}`, [
      ["points still free", `${(colony.points.length / 3).toLocaleString("en-GB")} of ${space.points.toLocaleString("en-GB")}`],
      ["pieces of wood", (colony.x.length - 1).toLocaleString("en-GB")],
      ["twigs", colony.children.filter((c) => c === 0).length.toLocaleString("en-GB")],
      ["foot of the trunk", `${(colony.thickness(0.004, num(params, "pipe", 2.2))[0]! * 200).toFixed(1)} cm across`],
    ]);
    footer(ui, "drag to look round · scroll to go nearer · R: grow another");
  });
}
export function pointer(event: LabPointerEvent): void {
  if (!view) return;
  if (event.kind === "wheel") zoomed = Math.min(3, Math.max(0.2, zoomed * Math.exp((event.delta ?? 0) * 0.0012)));
  else view.pointer(event);
}
export function key(event: LabKeyEvent): void {
  if (event.kind === "down" && event.code === "KeyR") again++;
}
