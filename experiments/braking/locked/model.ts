// No ABS: each brake gets what the pedal asks. Stamp on the pedal and the
// brakes give more torque than the tyres can take, so the wheels stop
// turning and the tyres slide. A sliding tyre grips less than one rolling
// at the slip of its peak (on a dry road about 10% less, much less on
// ice), and, worse, a locked tyre has no grip to spare sideways: the
// steering does nothing, and the car goes where it was heading.

import type { Params, Wheel } from "../shared/fourwheel.ts";
import { BrakeSystem, type Sensed } from "../shared/brakes.ts";
import { TYRE } from "../shared/tyre.ts";

export class Locked extends BrakeSystem {
  private stopped = 0;

  protected control(_dt: number, sensed: Sensed[], wheels: Wheel[], speed: number): number[] {
    this.stopped = wheels.filter((w) => w.omega * TYRE.radius < 0.1 * Math.max(speed, 0.5) && speed > 1).length;
    return sensed.map((s) => s.demand);
  }

  status(): string {
    if (this.pedal <= 0) return "no ABS: the pedal works the brakes directly";
    return this.stopped > 0 ? `no ABS: ${this.stopped === 4 ? "all four wheels" : `${this.stopped} wheel${this.stopped > 1 ? "s" : ""}`} locked` : "no ABS: braking";
  }
}

export function make(_params: Params = {}): Locked {
  return new Locked();
}
