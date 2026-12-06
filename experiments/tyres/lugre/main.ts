/// <reference path="../../../sdk/web/simlab.d.ts" />
// LuGre friction (model.ts) on the shared test rig (../shared/rig.ts), or in
// one of its two scenes (scenes.ts): a car parked on a slope, and a car
// towed with its wheels locked, each beside a plain slip formula.

import { num, rig } from "../shared/rig.ts";
import { surface } from "../shared/tyre.ts";
import { friction, model } from "./model.ts";
import { drawSlope, drawTow, SlopeScene, SPEEDUP, TowScene } from "./scenes.ts";

const r = rig(model);
const STEP = 0.001;
let slope = new SlopeScene();
let tow = new TowScene();
let built = "";

/** The scene's own parameters: changing them starts it again. */
function sceneKey(lab: Lab): string {
  const p = lab.params;
  return JSON.stringify([p.scene, p.surface, p.slope, p.pull, p.sliding, p.stribeck, p.damping]);
}

export function setup(lab: Lab): void {
  r.setup(lab);
}

export function draw(lab: Lab): void {
  const p = lab.params;
  const scene = String(p.scene ?? "Tyre on the rig");
  if (scene === "Tyre on the rig") {
    r.draw(lab);
    return;
  }
  if (sceneKey(lab) !== built) {
    built = sceneKey(lab);
    slope = new SlopeScene();
    tow = new TowScene();
  }
  const s = surface(p.surface);
  const f = friction(s, p);
  const steps = Math.round((Math.min(lab.delta, 0.1) * SPEEDUP) / STEP);
  if (scene === "Parked on a slope") {
    const percent = num(p, "slope", 30);
    for (let i = 0; i < steps; i++) slope.step(STEP, percent, s, f);
    drawSlope(lab, slope, percent);
  } else {
    const speed = num(p, "pull", 0.05);
    for (let i = 0; i < steps; i++) tow.step(STEP, speed, s, f);
    tow.record();
    drawTow(lab, tow, speed);
  }
}

export function pointer(event: LabPointerEvent, lab: Lab): void {
  r.pointer(event, lab);
}

export function key(event: LabKeyEvent, lab: Lab): void {
  if (event.kind === "down" && event.code === "KeyR") built = "";
  r.key(event, lab);
}
