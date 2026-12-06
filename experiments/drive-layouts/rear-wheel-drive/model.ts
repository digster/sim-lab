// Rear-wheel drive: the gearbox drives the rear axle through an open
// differential; the front wheels only steer. Accelerating moves load onto
// the driven tyres, so on a dry road it launches harder than front drive,
// and steering and driving are shared between different tyres. But the
// rear tyres drive and hold the tail in a corner at once: add power in a
// corner and the rear runs out of grip first, so the tail steps out.
// Sports cars and larger saloons are built this way.

import type { Params, Wheel } from "../shared/fourwheel.ts";
import { caseSpeed, Layout, openAxle, rear, spinning } from "../shared/layout.ts";

export class RearDrive extends Layout {
  readonly driven = [false, false, true, true];
  private words = "";

  protected caseSpeed(wheels: Wheel[]): number {
    return caseSpeed(rear(wheels));
  }

  protected drive(dt: number, torque: number, wheels: Wheel[]): void {
    openAxle(dt, torque, rear(wheels));
    this.words = spinning(wheels);
  }

  status(): string {
    return this.words ? `rear drive: ${this.words}` : "rear drive: all the torque to the rear axle";
  }
}

export function make(params: Params = {}): RearDrive {
  return new RearDrive(params.traction !== false);
}
