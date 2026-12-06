/// <reference path="../../../sdk/web/simlab.d.ts" />
// The sketch: the shared body, view and loop (../shared), stepped by this
// algorithm's solver (solver.ts). Press on the cube to grab and throw it;
// Space presses a plate down on it.

import { sketch } from "../shared/sketch.ts";
import { step } from "./solver.ts";

const s = sketch(step, () => {}, [0.18, 0.55, 0.12]);

export function setup(lab: Lab): void {
  s.setup(lab);
}

export function draw(lab: Lab): void {
  s.draw(lab);
}

export function pointer(event: LabPointerEvent, lab: Lab): void {
  s.pointer(event, lab);
}

export function key(event: LabKeyEvent, lab: Lab): void {
  s.key(event, lab);
}
