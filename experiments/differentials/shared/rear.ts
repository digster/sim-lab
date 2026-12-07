// The drive the Differentials algorithms share: the engine and automatic
// gearbox (autobox.ts) turning the rear axle through a final drive of 3.15,
// and a differential that decides how the axle's torque is split between
// the left and right wheels. Each algorithm's model.ts is that split.

import { AutoBox, FINAL } from "./autobox.ts";
import type { Driveline, Wheel } from "./fourwheel.ts";
import { TYRE } from "./tyre.ts";

/** A rear wheel and what turns with it (half-shaft, its side of the differential) (kg m²). */
export const WHEEL_INERTIA = TYRE.inertia + 0.3;

export interface Yaw {
  actual: number;
  wanted: number;
  speed: number;
}

export abstract class RearDrive implements Driveline {
  readonly driven = [false, false, true, true];
  readonly box = new AutoBox();
  /** The torque into the axle this step (N m). */
  axle = 0;

  reset(speed: number): void {
    this.box.reset((speed / TYRE.radius) * FINAL);
  }

  step(dt: number, throttle: number, wheels: Wheel[], yaw: Yaw): void {
    const left = wheels[2]!;
    const right = wheels[3]!;
    // The differential's case turns at the average of its wheels.
    const shaft = ((left.omega + right.omega) / 2) * FINAL;
    this.axle = this.box.step(dt, throttle, shaft, (yaw.speed / TYRE.radius) * FINAL) * FINAL;
    this.split(dt, this.axle, left, right, yaw);
  }

  /** Splits the axle's torque between the wheels and advances their spins. */
  protected abstract split(dt: number, torque: number, left: Wheel, right: Wheel, yaw: Yaw): void;

  engineSpeed(): number {
    return this.box.engine.omega;
  }

  gear(): string {
    return this.box.gear();
  }

  abstract status(): string;
}

/** Which rear wheel slips more, as words, for the status lines. */
export function spinning(left: Wheel, right: Wheel, speed: number): string {
  const s = (w: Wheel): number => (w.omega * TYRE.radius - speed) / Math.max(speed, 1);
  const l = s(left);
  const r = s(right);
  if (Math.max(l, r) < 0.25) return "";
  return l > r ? "the left wheel spins" : "the right wheel spins";
}
