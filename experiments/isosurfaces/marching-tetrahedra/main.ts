/// <reference path="../../../sdk/web/simlab.d.ts" />
// The sketch: the shared field, grid, view and loop (../shared), meshed by
// this algorithm's mesher (mesher.ts). Drag to orbit, scroll to zoom.

import { sketch } from "../shared/sketch.ts";
import { mesh } from "./mesher.ts";

const s = sketch(mesh, "Marching tetrahedra");

export function setup(lab: Lab): void {
  s.setup(lab);
}

export function draw(lab: Lab): void {
  s.draw(lab);
}

export function pointer(event: LabPointerEvent, lab: Lab): void {
  s.pointer(event, lab);
}
