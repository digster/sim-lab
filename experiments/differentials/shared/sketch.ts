/// <reference path="../../../sdk/web/simlab.d.ts" />
// The loop every Differentials sketch shares: the scene's run (world.ts)
// stepped at 1 ms, drawn once a frame; a scripted run starts again when it
// is over (its results logged), R starts it again, W A S D take over, the
// wheel zooms.

import type { Driveline, Params } from "./fourwheel.ts";
import { sceneFor } from "./scenes.ts";
import { Run, View } from "./world.ts";

const STEP = 0.001;

export function sketch(make: (params: Params) => Driveline, label: string, tint: string) {
  let run: Run;
  let view: View;
  let built = "";

  function build(lab: Lab): void {
    built = JSON.stringify(lab.params);
    run = new Run(make(lab.params), sceneFor(lab.params));
    view.reset(run.scene);
  }

  return {
    setup(lab: Lab): void {
      view = new View(tint);
      build(lab);
    },
    draw(lab: Lab): void {
      if (JSON.stringify(lab.params) !== built) build(lab);
      if (run.finished()) {
        const notes = run.scene.notes();
        if (notes.length > 0) console.log(`${label}, ${run.scene.name.toLowerCase()}: ${notes.join("; ")}`);
        build(lab);
      }
      const steps = Math.max(1, Math.round(Math.min(lab.delta, 0.05) / STEP));
      for (let i = 0; i < steps; i++) run.step(STEP, lab.keys);
      run.record();
      view.mark(run.car);
      view.draw(lab, run, label, []);
    },
    pointer(event: LabPointerEvent): void {
      if (event.kind === "wheel") view.zoom = Math.max(0.3, Math.min(4, view.zoom * Math.exp(-(event.delta ?? 0) * 0.001)));
    },
    key(event: LabKeyEvent, lab: Lab): void {
      if (event.kind !== "down") return;
      if (event.code === "KeyR") build(lab);
      else run.key(event.code);
    },
  };
}
