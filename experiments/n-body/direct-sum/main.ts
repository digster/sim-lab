/// <reference path="../../../sdk/web/simlab.d.ts" />
// The sketch: the shared galaxies, stepping and drawing (../shared), with
// accelerations by direct summation (gravity.ts).

import { sketch } from "../shared/sketch.ts";
import { accelerate } from "./gravity.ts";

const s = sketch(accelerate);

export function setup(lab: Lab): void {
  s.setup(lab);
}

export function draw(lab: Lab): void {
  s.draw(lab);
}

export function pointer(event: LabPointerEvent, lab: Lab): void {
  s.pointer(event, lab);
}
