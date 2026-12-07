// The limited-slip differential (a Salisbury, or clutch-pack, type): an
// open differential with clutch plates between the two sides. The clutches
// resist any difference in speed with up to a preload (springs) plus a
// share of the torque going through (the ramps that drive the clutches
// press them harder under load). So when one wheel starts to spin, the
// clutch passes torque to its partner: the gripping wheel can get more
// than the spinning one, by up to the locking share of the input. In a
// gentle corner, with little torque, it hardly locks and the wheels turn
// freely.
//
// With TL and TR the wheels' torques, the clutch torque Tc moves torque from
// the faster wheel to the slower: TL = T/2 − Tc, TR = T/2 + Tc, |Tc| up to
// preload + locking × |T| / 2, so |TL − TR| ≤ locking × |T| + 2 × preload.

import type { Params } from "../shared/fourwheel.ts";
import { spin, type Wheel } from "../shared/fourwheel.ts";
import { couple } from "../shared/powertrain.ts";
import { RearDrive, spinning, WHEEL_INERTIA, type Yaw } from "../shared/rear.ts";

export class LimitedSlip extends RearDrive {
  readonly preload: number;
  readonly locking: number;
  /** The clutch's torque last step (N m, from left to right), and its capacity. */
  clutch = 0;
  capacity = 0;
  private words = "";

  constructor(preload: number, locking: number) {
    super();
    this.preload = preload;
    this.locking = locking;
  }

  protected split(dt: number, torque: number, left: Wheel, right: Wheel, yaw: Yaw): void {
    this.capacity = this.preload + (this.locking * Math.abs(torque)) / 2;
    const res = couple(
      dt,
      { omega: left.omega, inertia: WHEEL_INERTIA, torque: torque / 2 + left.road },
      { omega: right.omega, inertia: WHEEL_INERTIA, torque: torque / 2 + right.road },
      [{ capacity: this.capacity, ratio: 1 }],
    );
    this.clutch = res.torques[0] ?? 0;
    left.drive = torque / 2 - this.clutch;
    right.drive = torque / 2 + this.clutch;
    left.omega = spin(res.driving, 0, left.brake, WHEEL_INERTIA, dt);
    right.omega = spin(res.driven, 0, right.brake, WHEEL_INERTIA, dt);
    this.words = res.locked === 0 ? "" : spinning(left, right, yaw.speed);
  }

  status(): string {
    const moved = Math.abs(this.clutch * 2);
    return this.words ? `limited-slip: ${this.words}; the clutch moves ${Math.round(moved)} N m across` : `limited-slip: locked or free, ${Math.round(moved)} N m across`;
  }
}

export function make(params: Params = {}): LimitedSlip {
  const preload = typeof params.preload === "number" ? params.preload : 60;
  const locking = typeof params.locking === "number" ? params.locking / 100 : 0.4;
  return new LimitedSlip(preload, locking);
}
