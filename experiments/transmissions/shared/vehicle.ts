// The car each transmission drives, in a straight line: the reference car
// (car.ts) with its rear wheels driven through the shared tyre (tyre.ts), so
// a hard launch can spin them; weight moves to the rear as it accelerates;
// front brakes act on the body (their wheels are not simulated). Each
// algorithm's model.ts is a Drivetrain: everything from the engine (or
// motor) to the rear wheels, which it turns.

import { CAR, G, axleLoads } from "./car.ts";
import { type Surface, TYRE, TyreSlip } from "./tyre.ts";

/** What the driver asks for. */
export interface Controls {
  throttle: number;
  brake: number;
  /** Clutch pedal, 0 up (engaged) to 1 down: the manual only. */
  clutch: number;
  /** The lever (manual only): a gear, neutral, or null to leave it. */
  gear: number | "N" | null;
}

/** One device in the chain, for the diagram. */
export interface Device {
  name: string;
  /** Speed (rad/s) and torque out (N m). */
  speed: number;
  torque: number;
  /** How it is joined to what drives it. */
  state: "locked" | "slipping" | "open" | "fluid" | "rigid";
  /** A short note: the ratio, the gear. */
  note: string;
}

export interface Drivetrain {
  /** The driven (rear) wheels' speed (rad/s). */
  wheels: number;
  /** The torque it drives the wheels with this step (N m, both wheels). */
  wheelTorque: number;
  reset(speed: number): void;
  /** One step: the road's torque on the wheels (N m, against them when driving) and the rear brakes' torque. */
  step(dt: number, c: Controls, roadTorque: number, brake: number): void;
  /** The gear shown ("1", "N", "D3", "–"). */
  gear(): string;
  /** Engine or motor speed (rad/s). */
  engineSpeed(): number;
  devices(): Device[];
  /** Full-throttle tractive force at the wheels (N) against speed (m/s), one curve per gear. */
  curves(): { label: string; points: [number, number][] }[];
  /** The scripted driver's pedals and lever for this drivetrain (the manual has its own). */
  script?(dt: number, c: Controls, speed: number): Controls;
  /** Keys this drivetrain reads itself (the manual's lever and clutch). */
  keys?(c: Controls, keys: ReadonlySet<string>): Controls;
  /** A one-line status (stalled, shifting). */
  status(): string;
  /** Heat made in the clutches so far (J). */
  heat: number;
}

/** Front wheels' spin inertia, as extra mass on the body (kg). */
const FRONT_WHEELS = (2 * TYRE.inertia) / TYRE.radius ** 2;

export class StraightCar {
  /** Speed (m/s) and distance (m). */
  v = 0;
  x = 0;
  /** Acceleration (m/s²), and the lagged value the load transfer follows. */
  a = 0;
  private lag = 0;
  private rear = new TyreSlip();
  /** The rear tyres' force (N, both) and load (N, the axle). */
  drive = 0;
  rearLoad = 0;

  reset(speed: number): void {
    this.v = speed;
    this.x = 0;
    this.a = 0;
    this.lag = 0;
    this.rear.reset();
  }

  step(dt: number, c: Controls, train: Drivetrain, s: Surface): void {
    const [staticF, staticR] = axleLoads();
    this.lag += (this.a - this.lag) * Math.min(1, dt / 0.1);
    const transfer = (CAR.mass * this.lag * CAR.cgHeight) / CAR.wheelbase;
    this.rearLoad = Math.max(0, staticR + transfer);
    const frontLoad = Math.max(0, staticF - transfer);
    const [fx] = this.rear.update(dt, this.v, 0, train.wheels * TYRE.radius, s, this.rearLoad / 2, CAR.rearGrip);
    this.drive = 2 * fx;
    const braking = c.brake * CAR.brakeTorque;
    train.step(dt, c, -this.drive * TYRE.radius, braking * (1 - CAR.brakeFront));
    // Front brakes on the body, no more than the front tyres can take.
    const front = Math.min((braking * CAR.brakeFront) / TYRE.radius, s.mu * frontLoad);
    const rolling = CAR.rolling * CAR.mass * G * Math.min(1, Math.abs(this.v) / 0.5) * Math.sign(this.v);
    const resist = CAR.drag * this.v * Math.abs(this.v) + rolling + front * (this.v > 0.01 ? 1 : 0);
    const before = this.v;
    this.v += (dt * (this.drive - resist)) / (CAR.mass + FRONT_WHEELS);
    // The front brakes stop the car; they never push it backwards. Stopped
    // and braked, the car settles on its springs and the tyres' twist from
    // braking relaxes.
    if (before >= 0 && this.v < 0 && c.brake > 0) this.v = 0;
    if (this.v === 0 && c.brake > 0) this.rear.relax(dt / 0.3);
    this.a = (this.v - before) / dt;
    this.x += this.v * dt;
  }
}

/** The driven wheels' and everything joined to them: rear wheels' inertia (kg m²). */
export const REAR_WHEELS = 2 * TYRE.inertia;

/**
 * The rear brakes on the driven body after a step: they slow it towards rest
 * and never turn it backwards (`inertia` is everything moving with the
 * wheels, seen at the wheels).
 */
export function brakeWheels(omega: number, brake: number, inertia: number, dt: number): number {
  const step = (brake * dt) / inertia;
  return Math.abs(omega) <= step ? 0 : omega - Math.sign(omega) * step;
}

/** The tractive force (N) a wheel torque (N m) gives. */
export function force(wheelTorque: number): number {
  return wheelTorque / TYRE.radius;
}

/** Road speed (m/s) for a wheel speed (rad/s). */
export function speedOf(wheels: number): number {
  return wheels * TYRE.radius;
}
