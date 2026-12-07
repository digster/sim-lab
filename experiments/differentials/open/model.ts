// The open differential: the one in almost every car. Its spider gears let
// the wheels turn at different speeds round a corner (the outside wheel
// travels further) while always giving them equal torque. Equal torque is
// the catch: a wheel can only take as much torque as its tyre can push
// against the road, so when one wheel is on ice, or lifted off the ground
// in a tight corner, it spins, takes almost nothing, and its partner, on
// dry tarmac, gets the same almost nothing.

import type { Wheel } from "../shared/fourwheel.ts";
import { spin } from "../shared/fourwheel.ts";
import { RearDrive, spinning, WHEEL_INERTIA, type Yaw } from "../shared/rear.ts";

export class Open extends RearDrive {
  private words = "";

  protected split(dt: number, torque: number, left: Wheel, right: Wheel, yaw: Yaw): void {
    for (const w of [left, right]) {
      w.drive = torque / 2;
      w.omega = spin(w.omega, torque / 2 + w.road, w.brake, WHEEL_INERTIA, dt);
    }
    this.words = spinning(left, right, yaw.speed);
  }

  status(): string {
    return this.words ? `open: ${this.words}, and both get only what it can take` : "open: equal torque to each wheel";
  }
}

export function make(): Open {
  return new Open();
}
