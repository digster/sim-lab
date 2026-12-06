/// <reference path="../../../sdk/web/simlab.d.ts" />
// The loop every Soft Bodies sketch shares: build the cube, step it with the
// algorithm's solver at a fixed 1/60 s a frame, draw it, and log its volume
// now and then. *Squash* presses a plate down on it for a second.

import { Body, type Solver } from "./body.ts";
import { View } from "./view.ts";

export function sketch(solve: Solver, reset: () => void, tint: [number, number, number]): {
  setup: (lab: Lab) => void;
  draw: (lab: Lab) => void;
  pointer: (event: LabPointerEvent, lab: Lab) => void;
  key: (event: LabKeyEvent, lab: Lab) => void;
} {
  let body: Body;
  let view: View;
  let built = -1;
  let steps = 0;
  let squashUntil = -1;
  let exploded = false;

  function build(lab: Lab): void {
    built = Number(lab.params.particles ?? 6);
    body = new Body(built);
    reset();
    steps = 0;
    exploded = false;
  }

  return {
    setup(lab: Lab): void {
      view = new View(lab);
      build(lab);
    },
    draw(lab: Lab): void {
      if (Number(lab.params.particles ?? 6) !== built) build(lab);
      if (!exploded) {
        // The plate: down to a third of the cube's size while squashing.
        body.ceiling = steps < squashUntil ? 0.3 : Infinity;
        solve(body, 1 / 60, lab.params);
        steps++;
        if (!body.finite()) {
          exploded = true;
          console.warn("soft body: the simulation blew up; change a parameter to start again.");
        } else if (steps % 240 === 0) {
          console.log(`soft body: volume ${(body.volumeRatio() * 100).toFixed(1)}% of rest, ${body.inverted()} tetrahedra inside out`);
        }
      }
      if (!exploded) view.draw(lab, body, tint);
    },
    pointer(event: LabPointerEvent): void {
      view.pointer(event, body);
    },
    key(event: LabKeyEvent): void {
      // Space presses the plate for a second.
      if (event.kind === "down" && event.code === "Space") squashUntil = steps + 60;
    },
  };
}
