/// <reference path="../../../sdk/web/simlab.d.ts" />
// The loop every Transmissions sketch shares: the run (run.ts) stepped at
// 1 ms, the view (view.ts) drawn once a frame. R starts again and gives the
// car back to the script; driving keys take it over.

import { Run } from "./run.ts";
import type { Drivetrain } from "./vehicle.ts";
import { View } from "./view.ts";

const STEP = 0.001;

export function sketch(
  make: () => Drivetrain,
  label: string,
  tint: string,
): {
  setup: (lab: Lab) => void;
  draw: (lab: Lab) => void;
  key: (event: LabKeyEvent, lab: Lab) => void;
} {
  let run: Run;
  let view: View;
  let built = "";
  let logged: number | null = null;

  function build(lab: Lab): void {
    built = JSON.stringify(lab.params);
    run = new Run(make(), lab.params.surface);
    view.reset();
    logged = null;
  }

  return {
    setup(lab: Lab): void {
      view = new View(tint);
      build(lab);
    },
    draw(lab: Lab): void {
      if (JSON.stringify(lab.params) !== built) build(lab);
      const steps = Math.max(1, Math.round(Math.min(lab.delta, 0.05) / STEP));
      for (let i = 0; i < steps; i++) run.step(STEP, lab.keys);
      run.record();
      if (run.zeroTo100 !== null && run.zeroTo100 !== logged) {
        logged = run.zeroTo100;
        console.log(`${label}: 0–100 km/h in ${run.zeroTo100.toFixed(2)} s, ${(run.train.heat / 1000).toFixed(0)} kJ of clutch heat so far`);
      }
      view.draw(lab, run, label);
    },
    key(event: LabKeyEvent, lab: Lab): void {
      if (event.kind !== "down") return;
      if (event.code === "KeyR") build(lab);
      else run.key(event.code);
    },
  };
}
