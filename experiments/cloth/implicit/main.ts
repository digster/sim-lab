/// <reference path="../../../sdk/web/simlab.d.ts" />
// The sketch: the shared cloth, view and loop (../shared), stepped by this
// algorithm's solver (solver.ts).

import { sketch } from "../shared/sketch.ts";
import { step } from "./solver.ts";

const s = sketch(step);

export function setup(lab: Lab): void {
  s.setup(lab);
}

export function draw(lab: Lab): void {
  s.draw(lab);
}

export function pointer(event: LabPointerEvent, lab: Lab): void {
  s.pointer(event, lab);
}
