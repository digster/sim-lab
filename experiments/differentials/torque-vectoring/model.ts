// Torque vectoring: a differential whose split is chosen by a controller,
// as in an active differential (clutches on each side, as in Audi's sport
// differential or GKN's twin-clutch units). It can send more torque to
// either wheel, whichever is faster, which an open or limited-slip
// differential cannot.
//
// The controller does two things. It moves torque away from a wheel that
// spins (like a limited-slip). And it steers the car with it: more torque to
// the outside wheel pushes the car into the turn. It compares the yaw rate
// with what the steering asks for (v tan δ / L, neutral steer) and moves
// gain × (asked − actual) of torque to the outside, so an understeering car
// is helped round, but never onto a wheel that already spins. The split is
// TL = T/2 − ΔT, TR = T/2 + ΔT, ΔT at most half the axle's torque plus 300 N m.

import type { Params } from "../shared/fourwheel.ts";
import { spin, type Wheel } from "../shared/fourwheel.ts";
import { RearDrive, spinning, WHEEL_INERTIA, type Yaw } from "../shared/rear.ts";
import { TYRE } from "../shared/tyre.ts";

export class TorqueVectoring extends RearDrive {
  readonly gain: number;
  /** Torque moved to the right wheel (N m, − to the left). */
  shift = 0;
  private words = "";

  constructor(gain: number) {
    super();
    this.gain = gain;
  }

  protected split(dt: number, torque: number, left: Wheel, right: Wheel, yaw: Yaw): void {
    const ground = Math.max(Math.abs(yaw.speed), 1);
    const slip = (w: Wheel): number => (w.omega * TYRE.radius - yaw.speed) / ground;
    const most = Math.abs(torque) / 2 + 300;
    // Away from the wheel that spins (beyond 10%), towards its partner, but
    // no more than 60% of what it could move: the rest is kept for the yaw.
    const spinShift = Math.max(-0.6 * most, Math.min(0.6 * most, 3000 * (Math.max(0, slip(left) - 0.1) - Math.max(0, slip(right) - 0.1))));
    // Towards the outside wheel when the car turns less than asked, and
    // away from it when it turns more (as on a split surface, where the
    // gripping side pushes the car round). Only at speed.
    let yawShift = Math.abs(yaw.speed) > 1 ? this.gain * (yaw.wanted - yaw.actual) : 0;
    // Never more torque onto a wheel that already spins: the yaw's share
    // towards it fades out as its slip passes 15%.
    const target = yawShift > 0 ? right : left;
    yawShift *= Math.max(0, 1 - (slip(target) - 0.15) / 0.15);
    const want = Math.max(-most, Math.min(most, spinShift + yawShift));
    this.shift += (want - this.shift) * Math.min(1, dt / 0.05);
    for (const [w, t] of [
      [left, torque / 2 - this.shift],
      [right, torque / 2 + this.shift],
    ] as const) {
      w.drive = t;
      w.omega = spin(w.omega, t + w.road, w.brake, WHEEL_INERTIA, dt);
    }
    this.words = spinning(left, right, yaw.speed);
  }

  status(): string {
    const side = this.shift > 0 ? "right" : "left";
    return `vectoring: ${Math.round(Math.abs(this.shift) * 2)} N m more to the ${side} wheel${this.words ? `; ${this.words}` : ""}`;
  }
}

export function make(params: Params = {}): TorqueVectoring {
  return new TorqueVectoring(typeof params.gain === "number" ? params.gain : 3000);
}
