// The brakes every Braking algorithm shares, and what each one changes.
//
// The pedal works a master cylinder, which sends pressure to each wheel's
// brake in a fixed balance (72% of the braking on the front); in the shared
// car (fourwheel.ts) that is each wheel's `brake` torque, set from the
// pedal before the driveline is called. This brake system sits where the
// driveline does, so it sees those demands, and an algorithm (`control`)
// chooses what each brake actually gets: never more than the pedal asks
// (a modulator can only hold or let pressure go), and reached through
// hydraulics that take time (about 0.12 s to full pressure, 0.06 s to
// empty). Then the brake's torque is that pressure times its pads' grip,
// which fades as the disc heats.
//
// Discs heat by the brake's power (torque × wheel speed) and cool by the
// air flowing past, faster at speed; the pads grip as new up to 250 °C and
// lose half their grip by 600 °C (brake fade).
//
// The engine drives the rear wheels (the automatic gearbox of the
// drivetrain experiments) when the pedal is off; while braking, the
// gearbox is out of gear, as a driver declutches.

import { AutoBox, FINAL } from "./autobox.ts";
import { CAR } from "./car.ts";
import { type Driveline, spin, type Wheel } from "./fourwheel.ts";
import { TYRE } from "./tyre.ts";

/** A wheel and what turns with it (kg m²): the rear ones turn their half-shafts too. */
export const WHEEL_INERTIA = [TYRE.inertia, TYRE.inertia, TYRE.inertia + 0.3, TYRE.inertia + 0.3];

/** The most each brake gives, cold, at full pedal (N m). */
export const FULL = [0, 1, 2, 3].map((i) => (CAR.brakeTorque * (i < 2 ? CAR.brakeFront : 1 - CAR.brakeFront)) / 2);

/** The hydraulics: how fast a brake's pressure can rise and fall (shares of full per second). */
export const BUILD = 8;
export const DUMP = 16;

/** Discs: heat capacity (J/K, front and rear), and cooling (W/K) at rest and per m/s of speed. */
export const DISC = { capacity: [2800, 2800, 1800, 1800], still: 3, perSpeed: 1, ambient: 20 };

/** The pads' grip as a share of new at a disc temperature (°C): fade above 250 °C, to half by 600 °C. */
export function padGrip(temperature: number): number {
  return Math.max(0.5, Math.min(1, 1 - (0.5 * (temperature - 250)) / 350));
}

/** What a controller sees of a wheel: its speed, its acceleration (from the last step), and what the pedal asks of its brake. */
export interface Sensed {
  /** Rim speed ωR (m/s) and its rate of change (m/s²): wheel-speed sensors. */
  rim: number;
  rimAccel: number;
  /** The brake torque the pedal asks for (N m) and the most this brake can give (N m, cold). */
  demand: number;
  full: number;
}

export abstract class BrakeSystem implements Driveline {
  readonly driven = [false, false, true, true];
  readonly box = new AutoBox();
  /** Each brake's pressure (N m it would give with new pads), the controller's target, the disc's temperature (°C). */
  pressure = [0, 0, 0, 0];
  target = [0, 0, 0, 0];
  temperature = [DISC.ambient, DISC.ambient, DISC.ambient, DISC.ambient];
  /** All the heat the brakes have taken (J). */
  heat = 0;
  /** The pedal (0 to 1), from the front demand. */
  pedal = 0;
  /** What a longitudinal accelerometer reads (m/s², smoothed over 20 ms), as stability control systems carry. */
  accelerometer = 0;
  private lastRim: number[] | null = null;
  private lastSpeed: number | null = null;

  reset(speed: number): void {
    this.box.reset((speed / TYRE.radius) * FINAL);
    this.pressure = [0, 0, 0, 0];
    this.target = [0, 0, 0, 0];
    this.lastRim = null;
    this.lastSpeed = null;
    this.accelerometer = 0;
  }

  step(dt: number, throttle: number, wheels: Wheel[], yaw: { actual: number; wanted: number; speed: number }): void {
    const rims = wheels.map((w) => w.omega * TYRE.radius);
    const last = this.lastRim ?? rims;
    this.lastRim = rims;
    const sensed: Sensed[] = wheels.map((w, i) => ({ rim: rims[i]!, rimAccel: (rims[i]! - last[i]!) / dt, demand: w.brake, full: FULL[i]! }));
    this.pedal = FULL[0]! > 0 ? wheels[0]!.brake / FULL[0]! : 0;
    const was = this.lastSpeed ?? yaw.speed;
    this.lastSpeed = yaw.speed;
    this.accelerometer += ((yaw.speed - was) / dt - this.accelerometer) * Math.min(1, dt / 0.02);
    // The controller's targets, never more than the pedal asks; the
    // hydraulics follow at their rates; the pads turn pressure into torque.
    const targets = this.control(dt, sensed, wheels, yaw.speed);
    wheels.forEach((w, i) => {
      const goal = Math.max(0, Math.min(sensed[i]!.demand, targets[i]!));
      this.target[i] = goal;
      const p = this.pressure[i]!;
      const full = FULL[i]!;
      this.pressure[i] = goal > p ? Math.min(goal, p + BUILD * full * dt) : Math.max(goal, p - DUMP * full * dt);
      w.brake = this.pressure[i]! * padGrip(this.temperature[i]!);
    });
    // The engine drives the rear wheels through an open differential when
    // the pedal is off; out of gear while braking.
    const braking = this.pedal > 0;
    const shaft = ((wheels[2]!.omega + wheels[3]!.omega) / 2) * FINAL;
    const torque = this.box.step(dt, braking ? 0 : throttle, shaft, (yaw.speed / TYRE.radius) * FINAL) * FINAL;
    for (const i of [2, 3]) {
      const w = wheels[i]!;
      w.drive = braking ? 0 : torque / 2;
      w.omega = spin(w.omega, w.drive + w.road, w.brake, WHEEL_INERTIA[i]!, dt);
    }
    // The discs: heated by the brakes' power (the front wheels turn after
    // this, so their speed from this step's start is used), cooled by the
    // air.
    const speed = Math.abs(yaw.speed);
    wheels.forEach((w, i) => {
      const power = w.brake * Math.abs(i < 2 ? w.omega : (rims[i]! / TYRE.radius + w.omega) / 2);
      this.heat += power * dt;
      const cooling = (DISC.still + DISC.perSpeed * speed) * (this.temperature[i]! - DISC.ambient);
      this.temperature[i] = this.temperature[i]! + ((power - cooling) * dt) / DISC.capacity[i]!;
    });
  }

  /**
   * The algorithm: each brake's target torque (N m, with new pads) from what
   * the wheel-speed sensors say and what the pedal asks. `wheels` and
   * `speed` (the car's true speed, m/s) are there for controllers that are
   * allowed to know them (an ideal slip controller); the rule-based ABS uses
   * only the sensors.
   */
  protected abstract control(dt: number, sensed: Sensed[], wheels: Wheel[], speed: number): number[];

  engineSpeed(): number {
    return this.box.engine.omega;
  }

  gear(): string {
    return this.pedal > 0 ? "N (braking)" : this.box.gear();
  }

  abstract status(): string;
}
