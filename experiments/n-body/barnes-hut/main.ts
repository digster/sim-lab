/// <reference path="../../../sdk/web/simlab.d.ts" />
// The sketch: the shared galaxies, stepping and drawing (../shared), with
// accelerations from the Barnes-Hut tree (tree.ts), and the tree drawn
// over the stars.

import { sketch } from "../shared/sketch.ts";
import { accelerate, lastTree } from "./tree.ts";

/** The tree's squares, as light: a faint blue line. */
const TREE: readonly [number, number, number] = [0.12, 0.17, 0.28];

const s = sketch(accelerate, (paint, toScreen, scale, lab) => {
  if (!lab.params.showTree) return;
  // Every node of the tree as a faint square: dense regions are finely
  // divided, empty space is a few big squares. Squares under 4 CSS pixels
  // are left out: too dense to read, and a Retina canvas has many.
  const tree = lastTree();
  const smallest = 4 * lab.pixelRatio;
  for (let k = 0; k < tree.count; k++) {
    if (tree.mass[k] === 0) continue;
    const half = tree.half[k]!;
    const size = 2 * half * scale;
    if (size < smallest) continue;
    const [x, y] = toScreen(tree.cx[k]! - half, tree.cy[k]! + half);
    paint.outline(x, y, size, size, TREE);
  }
});

export function setup(lab: Lab): void {
  s.setup(lab);
}

export function draw(lab: Lab): void {
  s.draw(lab);
}

export function pointer(event: LabPointerEvent, lab: Lab): void {
  s.pointer(event, lab);
}
