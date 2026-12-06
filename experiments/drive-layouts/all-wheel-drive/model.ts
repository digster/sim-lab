// All-wheel drive with a centre differential: a third differential, between
// the axles, lets the front and rear turn at different speeds (in a corner
// the front wheels travel further) and splits the torque between them in a
// fixed proportion, as a planetary set does (the carrier drives, the sun
// and ring take the two axles). Each axle then has an open differential of
// its own.
//
// With all four tyres driving, each needs to give less, so the launch is
// limited by the grip of the whole car rather than one axle's. The split
// decides which axle runs out first: more to the front and the car pushes
// wide under power, more to the rear and it rotates. Like an open
// differential, a fixed split is only as strong as the axle that grips
// least: if one axle spins, the other gets its share of the little it can
// take (real systems add a viscous coupling or clutches, or brake the
// spinning wheel).
//
// With a share s to the front, the axles get s T and (1 − s) T, and the
// gearbox turns at s ωf + (1 − s) ωr (the power in is the power out).

import type { Params, Wheel } from "../shared/fourwheel.ts";
import { caseSpeed, front, Layout, openAxle, rear, spinning } from "../shared/layout.ts";

export class AllWheelDrive extends Layout {
  readonly driven = [true, true, true, true];
  /** The front axle's share of the torque (0 to 1). */
  readonly share: number;
  private words = "";

  constructor(traction: boolean, share: number) {
    super(traction);
    this.share = share;
  }

  protected caseSpeed(wheels: Wheel[]): number {
    return this.share * caseSpeed(front(wheels)) + (1 - this.share) * caseSpeed(rear(wheels));
  }

  protected drive(dt: number, torque: number, wheels: Wheel[]): void {
    openAxle(dt, this.share * torque, front(wheels));
    openAxle(dt, (1 - this.share) * torque, rear(wheels));
    this.words = spinning(wheels);
  }

  status(): string {
    const split = `${Math.round(this.share * 100)} : ${Math.round((1 - this.share) * 100)}`;
    return this.words ? `all-wheel drive (${split}): ${this.words}` : `all-wheel drive: the torque split ${split}, front to rear`;
  }
}

export function make(params: Params = {}): AllWheelDrive {
  const share = typeof params.split === "number" ? params.split / 100 : 0.4;
  return new AllWheelDrive(params.traction !== false, share);
}
