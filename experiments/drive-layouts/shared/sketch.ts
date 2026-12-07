/// <reference path="../../../sdk/web/simlab.d.ts" />
// The loop every Drive Layouts sketch shares: the scene's run (world.ts)
// stepped at 1 ms, drawn once a frame; a scripted run starts again when it
// is over (its results logged), R starts it again, W A S D take over, the
// wheel zooms. The weight distribution parameter moves the car's centre of
// gravity.

import { FRONT_WEIGHT, type Params } from "./fourwheel.ts";
import type { Layout } from "./layout.ts";
import { sceneFor } from "./scenes.ts";
import { Run, View } from "./world.ts";

const STEP = 0.001;

export function sketch(make: (params: Params) => Layout, label: string, tint: string) {
  let run: Run;
  let line: Layout;
  let view: View;
  let built = "";

  function build(lab: Lab): void {
    built = JSON.stringify(lab.params);
    line = make(lab.params);
    const weight = typeof lab.params.weight === "number" ? lab.params.weight / 100 : FRONT_WEIGHT;
    run = new Run(line, sceneFor(lab.params), { frontWeight: weight });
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
      const cut = line.traction && run.controls.throttle > line.throttle + 0.02;
      const weight = `${Math.round((run.car.b / (run.car.a + run.car.b)) * 100)}% of the weight on the front`;
      view.draw(lab, run, label, [cut ? `traction control: ${Math.round(line.throttle * 100)}% of the throttle` : weight]);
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
