// The locked differential (a spool): the two wheels joined solid, so they
// always turn at the same speed and each takes whatever torque that needs.
// On a split surface the wheel on dry tarmac drives the car however much
// its partner on ice spins. In a corner it fights: the outside wheel must
// travel further than the inside one, so one of them is always scrubbing,
// and the car pushes wide. Trials cars, drag racers and many off-roaders
// (with a switch) use one.

import type { Wheel } from "../shared/fourwheel.ts";
import { spin } from "../shared/fourwheel.ts";
import { RearDrive, WHEEL_INERTIA, type Yaw } from "../shared/rear.ts";

export class Locked extends RearDrive {
  protected split(dt: number, torque: number, left: Wheel, right: Wheel, _yaw: Yaw): void {
    // One body: both wheels' inertia, the axle's torque and both road torques.
    const before = (left.omega + right.omega) / 2;
    const after = spin(before, torque + left.road + right.road, left.brake + right.brake, 2 * WHEEL_INERTIA, dt);
    const accel = (after - before) / dt;
    // Each wheel's share: what keeps it turning with the other.
    left.drive = WHEEL_INERTIA * accel - left.road;
    right.drive = WHEEL_INERTIA * accel - right.road;
    left.omega = after;
    right.omega = after;
  }

  status(): string {
    return "locked: both wheels at one speed, torque to whichever grips";
  }
}

export function make(): Locked {
  return new Locked();
}
