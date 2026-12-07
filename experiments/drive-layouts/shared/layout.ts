// The drive every Drive Layouts algorithm shares: the engine and automatic
// gearbox of the drivetrain experiments (autobox.ts), a final drive of 3.15
// on each driven axle, an open differential between each axle's wheels, and
// traction control on the throttle. What differs, and what each algorithm's
// model.ts says, is which axles the gearbox drives and how it shares its
// torque between them.

import { AutoBox, FINAL } from "./autobox.ts";
import { type Driveline, spin, type Wheel } from "./fourwheel.ts";
import { peakSlip, TYRE } from "./tyre.ts";

/** A wheel and what turns with it (half-shaft, its side of the differential) (kg m²). */
export const WHEEL_INERTIA = TYRE.inertia + 0.3;

export interface Yaw {
  actual: number;
  wanted: number;
  speed: number;
}

/** An axle's two wheels, left then right. */
export type Axle = readonly [Wheel, Wheel];

export function front(wheels: Wheel[]): Axle {
  return [wheels[0]!, wheels[1]!];
}

export function rear(wheels: Wheel[]): Axle {
  return [wheels[2]!, wheels[3]!];
}

/** The speed an open differential's case turns at (rad/s, at the wheels): the average of its two wheels. */
export function caseSpeed([left, right]: Axle): number {
  return (left.omega + right.omega) / 2;
}

/** Drives an axle through an open differential: half the torque to each wheel, whatever their speeds. */
export function openAxle(dt: number, torque: number, [left, right]: Axle): void {
  for (const w of [left, right]) {
    w.drive = torque / 2;
    w.omega = spin(w.omega, torque / 2 + w.road, w.brake, WHEEL_INERTIA, dt);
  }
}

/** A wheel's slip ratio: how much faster its rim turns than it travels (at walking pace and below, against 2 m/s). */
export function slipRatio(w: Wheel): number {
  return (w.omega * TYRE.radius - w.ground) / Math.max(Math.abs(w.ground), 2);
}

export abstract class Layout implements Driveline {
  abstract readonly driven: readonly boolean[];
  readonly box = new AutoBox();
  /** Whether traction control is on. */
  readonly traction: boolean;
  /** The throttle traction control lets through (0 to 1), and the throttle the engine got last step. */
  allowed = 1;
  throttle = 0;
  /** The gearbox's output torque last step (N m), before the final drive. */
  shaft = 0;

  constructor(traction: boolean) {
    this.traction = traction;
  }

  reset(speed: number): void {
    this.box.reset((speed / TYRE.radius) * FINAL);
    this.allowed = 1;
  }

  step(dt: number, throttle: number, wheels: Wheel[], yaw: Yaw): void {
    this.throttle = this.traction ? Math.min(throttle, this.control(dt, wheels)) : throttle;
    const shaft = this.caseSpeed(wheels) * FINAL;
    this.shaft = this.box.step(dt, this.throttle, shaft, (yaw.speed / TYRE.radius) * FINAL);
    this.drive(dt, this.shaft * FINAL, wheels, yaw);
  }

  /**
   * Traction control, on the worst driven wheel's slip as a share of the
   * slip of the road's peak grip (it is told the surface; a real system
   * estimates it). A slow integrator finds the throttle that holds the
   * wheel at the peak; a proportional cut, on slip past the peak only,
   * catches a wheel that flares. Faster integrators chase the engine and
   * the converter round a limit cycle: on snow they lost 5 to 8% of the
   * grip-limited acceleration, this one 3%.
   */
  private control(dt: number, wheels: Wheel[]): number {
    let worst = 0;
    for (const w of wheels) if (w.driven) worst = Math.max(worst, slipRatio(w) / peakSlip(w.surface));
    const error = worst - 1;
    this.allowed = Math.max(0, Math.min(1, this.allowed - dt * 0.3 * error));
    return Math.max(0, Math.min(1, this.allowed - 2 * Math.max(0, error)));
  }

  /** The speed (rad/s, at the wheels) of what the gearbox turns. */
  protected abstract caseSpeed(wheels: Wheel[]): number;

  /** Shares the gearbox's torque (N m, after the final drive) between the wheels and advances the driven wheels' spins. */
  protected abstract drive(dt: number, torque: number, wheels: Wheel[], yaw: Yaw): void;

  engineSpeed(): number {
    return this.box.engine.omega;
  }

  gear(): string {
    return this.box.gear();
  }

  abstract status(): string;
}

/**
 * Which driven wheels spin (faster than they travel by 25%, or by 1.3 times
 * the slip of the road's peak grip where that is more, as on snow), as
 * words for the status lines ("" if none does).
 */
export function spinning(wheels: Wheel[]): string {
  const names = ["front left", "front right", "rear left", "rear right"];
  const spins = wheels.map((w) => w.driven && slipRatio(w) > Math.max(0.25, 1.3 * peakSlip(w.surface)));
  const count = spins.filter(Boolean).length;
  if (count === 0) return "";
  if (count === 4) return "all four wheels spin";
  if (count === 2 && spins[0] && spins[1]) return "both front wheels spin";
  if (count === 2 && spins[2] && spins[3]) return "both rear wheels spin";
  const which = names.filter((_, i) => spins[i]);
  return `the ${which.join(" and ")} wheel${count > 1 ? "s spin" : " spins"}`;
}
