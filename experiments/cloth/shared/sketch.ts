/// <reference path="../../../sdk/web/simlab.d.ts" />
// The loop every Cloth sketch shares: build the scene, step it with the
// algorithm's solver at a fixed 1/60 s a frame, draw it, and log how much
// the cloth stretches now and then. Each algorithm's main.ts passes its
// solver in.

import { gust, makeScene, type Cloth, type Solver } from "./cloth.ts";
import { View } from "./view.ts";

export function sketch(solve: Solver): {
  setup: (lab: Lab) => void;
  draw: (lab: Lab) => void;
  pointer: (event: LabPointerEvent, lab: Lab) => void;
} {
  let cloth: Cloth;
  let view: View;
  let built = "";
  let steps = 0;
  let windBase: [number, number, number] = [0, 0, 0];
  let exploded = false;

  function build(lab: Lab): void {
    cloth = makeScene(String(lab.params.scene), Number(lab.params.particles ?? 24));
    windBase = [...cloth.wind];
    built = `${String(lab.params.scene)}:${Number(lab.params.particles ?? 24)}`;
    steps = 0;
    exploded = false;
  }

  return {
    setup(lab: Lab): void {
      view = new View(lab);
      build(lab);
    },
    draw(lab: Lab): void {
      if (`${String(lab.params.scene)}:${Number(lab.params.particles ?? 24)}` !== built) build(lab);
      if (!exploded) {
        const time = steps / 60;
        if (windBase.some((w) => w !== 0)) gust(cloth, windBase, Number(lab.params.wind ?? 1), time);
        const started = performance.now();
        solve(cloth, 1 / 60, lab.params, time);
        steps++;
        if (!cloth.finite()) {
          exploded = true;
          console.warn("cloth: the simulation blew up (positions are no longer finite): fewer substeps or stiffer springs than this method can take. Change a parameter to start again.");
        } else if (steps % 300 === 0) {
          console.log(`cloth: ${steps / 60} s, max stretch ${(cloth.maxStretch() * 100).toFixed(1)}%, step ${(performance.now() - started).toFixed(1)} ms`);
        }
      }
      if (!exploded) view.draw(lab, cloth);
    },
    pointer(event: LabPointerEvent): void {
      view.pointer(event);
    },
  };
}
