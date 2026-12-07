/// <reference path="../../../sdk/web/simlab.d.ts" />
// The loop every Vehicle Handling sketch shares: a run of the chosen
// manoeuvre (run.ts) stepped at 1 ms, the view (view.ts) drawn once a
// frame. A scripted run starts again when it is over; R starts it again at
// any time and gives the car back to the script. The wheel zooms.

import { type Readout, View } from "./view.ts";
import { Run } from "./run.ts";
import type { Vehicle } from "./vehicle.ts";

/** Physics step (s). */
export const STEP = 0.001;

export function sketch(
  make: () => Vehicle,
  label: string,
  tint: string,
): {
  setup: (lab: Lab) => void;
  draw: (lab: Lab) => void;
  pointer: (event: LabPointerEvent, lab: Lab) => void;
  key: (event: LabKeyEvent, lab: Lab) => void;
} {
  let run: Run;
  let view: View;
  let built = "";
  let lastNotes = "";

  /** Parameters that change the run: a change starts it again. */
  const runKey = (lab: Lab): string => JSON.stringify(lab.params);

  function build(lab: Lab): void {
    built = runKey(lab);
    run = new Run(make, String(lab.params.manoeuvre ?? "Skidpad"), lab.params);
    view.reset(run.course);
  }

  return {
    setup(lab: Lab): void {
      view = new View(tint);
      build(lab);
    },
    draw(lab: Lab): void {
      if (runKey(lab) !== built) build(lab);
      if (run.driver.finished) {
        const notes = run.notes().join("; ");
        if (notes) console.log(`${label}, ${run.manoeuvre.toLowerCase()}: ${notes}`);
        build(lab);
      }
      const steps = Math.max(1, Math.round(Math.min(lab.delta, 0.05) / STEP));
      for (let i = 0; i < steps; i++) run.step(STEP, lab.keys);
      const car = run.car;
      if (![car.x, car.y, car.u, car.v, car.r].every(Number.isFinite)) {
        console.warn(`${label}: the simulation blew up; starting again.`);
        build(lab);
        return;
      }
      view.record(car, run.driver.time);
      const notes = run.notes();
      const joined = notes.join("; ");
      if (joined !== lastNotes && run.manoeuvre === "Circuit" && joined) console.log(`${label}, circuit: ${joined}`);
      lastNotes = joined;
      const readout: Readout = {
        label,
        manual: run.driver.manual,
        manoeuvre: run.manoeuvre,
        notes,
        mu: run.surface.mu,
      };
      view.draw(lab, car, run.course, run.driver.target, readout);
    },
    pointer(event: LabPointerEvent, lab: Lab): void {
      if (event.kind === "wheel") {
        view.zoom = Math.max(0.3, Math.min(4, view.zoom * Math.exp(-(event.delta ?? 0) * 0.001)));
        return;
      }
      const held = event.kind !== "up" && event.kind !== "leave" && (event.kind === "down" || lab.pointer.down);
      run.driver.press(held ? { x: event.x, y: event.y, w: lab.width, h: lab.height } : null);
    },
    key(event: LabKeyEvent, lab: Lab): void {
      if (event.kind !== "down") return;
      if (event.code === "KeyR") build(lab);
      else run.driver.key(event.code);
    },
  };
}
