// A four-wheeled car for the drivetrain experiments (Differentials and Drive
// Layouts keep identical copies of this file; their tests check they match):
// the two-track model of Vehicle Handling (each wheel with its own load,
// slip and spin, lateral and fore-and-aft load transfer lagged as a sprung
// body follows), with a road surface under each wheel (one side on ice),
// a slope, and the driven wheels' spin left to a Driveline: whatever sits
// between the gearbox and the wheels (differentials, couplings).
//
// Body axes: x forward, y left; world: X east, Y north, heading anticlockwise
// from east. Wheels: 0 front left, 1 front right, 2 rear left, 3 rear right.

import { CAR, G } from "./car.ts";
import { peakMu, peakSlip, type Surface, TYRE, TyreSlip } from "./tyre.ts";

export type Params = Record<string, number | boolean | string>;

export interface Controls {
  steer: number;
  throttle: number;
  brake: number;
}

/** One wheel: where it is, what it carries, and what the road does to it. */
export interface Wheel {
  x: number;
  y: number;
  steer: number;
  /** Spin (rad/s), and the torques on it (N m): from the road (the tyre's force), the brakes, the driveline. */
  omega: number;
  /** Its speed over the ground along its own heading (m/s): what its rim would turn at with no slip. */
  ground: number;
  road: number;
  brake: number;
  drive: number;
  load: number;
  /** Force from the road in the wheel's frame (N), the most the tyre can give (N), slip as a share of peak. */
  fx: number;
  fy: number;
  capacity: number;
  slip: number;
  /** The surface under it. */
  surface: Surface;
  driven: boolean;
}

/** What turns the driven wheels: it integrates their spins (the others roll free). */
export interface Driveline {
  /** Which wheels it drives (front left, front right, rear left, rear right). */
  readonly driven: readonly boolean[];
  reset(speed: number): void;
  /**
   * One step: with the wheels' road and brake torques set, advance the
   * driven wheels' spins and set their `drive` torques. `yaw` is the car's
   * yaw rate and `wanted` what the steering asks for (for torque vectoring).
   */
  step(dt: number, throttle: number, wheels: Wheel[], yaw: { actual: number; wanted: number; speed: number }): void;
  /** The engine's speed (rad/s) and the gear, for the view. */
  engineSpeed(): number;
  gear(): string;
  /** A one-line description of what the differentials are doing. */
  status(): string;
}

/** The reference car's share of its weight on the front axle (b / L: 52%). */
export const FRONT_WEIGHT = CAR.b / CAR.wheelbase;

/** The front wheels' angles for a steer angle: Ackermann geometry. */
function ackermann(steer: number): [number, number] {
  if (Math.abs(steer) < 1e-6) return [steer, steer];
  const radius = CAR.wheelbase / Math.tan(steer);
  return [Math.atan(CAR.wheelbase / (radius - CAR.track / 2)), Math.atan(CAR.wheelbase / (radius + CAR.track / 2))];
}

/**
 * A wheel's spin after dt under a torque, with a brake that slows it but
 * never turns it backwards (friction that can hold the wheel still does).
 */
export function spin(omega: number, torque: number, brake: number, inertia: number, dt: number): number {
  const free = omega + (dt * torque) / inertia;
  const grip = (dt * brake) / inertia;
  if (Math.abs(free) <= grip) return 0;
  return free - Math.sign(free) * grip;
}

export class FourWheelCar {
  x = 0;
  y = 0;
  heading = 0;
  u = 0;
  v = 0;
  r = 0;
  ax = 0;
  ay = 0;
  steer = 0;
  /** Distance travelled (m). */
  travelled = 0;
  wheels: Wheel[];
  /** The centre of gravity's distance behind the front axle (a) and ahead of the rear (b) (m). */
  readonly a: number;
  readonly b: number;
  private tyres = [0, 1, 2, 3].map(() => new TyreSlip());
  private lagX = 0;
  private lagY = 0;

  /**
   * `frontWeight` is the share of the weight on the front axle: moving it
   * moves the centre of gravity along the same wheelbase (the mass, the
   * yaw inertia and the centre of gravity's height stay the reference car's).
   */
  constructor(driven: readonly boolean[], road: Surface, frontWeight = FRONT_WEIGHT) {
    this.b = CAR.wheelbase * frontWeight;
    this.a = CAR.wheelbase - this.b;
    const positions: [number, number][] = [
      [this.a, CAR.track / 2],
      [this.a, -CAR.track / 2],
      [-this.b, CAR.track / 2],
      [-this.b, -CAR.track / 2],
    ];
    this.wheels = positions.map(([x, y], i) => ({
      x,
      y,
      steer: 0,
      omega: 0,
      ground: 0,
      road: 0,
      brake: 0,
      drive: 0,
      load: 0,
      fx: 0,
      fy: 0,
      capacity: 1,
      slip: 0,
      surface: road,
      driven: driven[i]!,
    }));
  }

  place(x: number, y: number, heading: number, speed: number): void {
    Object.assign(this, { x, y, heading, u: speed, v: 0, r: 0, ax: 0, ay: 0, steer: 0, travelled: 0, lagX: 0, lagY: 0 });
    for (const w of this.wheels) w.omega = speed / TYRE.radius;
    for (const t of this.tyres) t.reset();
  }

  /** Where wheel i is in the world (m). */
  wheelAt(i: number): [number, number] {
    const w = this.wheels[i]!;
    const c = Math.cos(this.heading);
    const s = Math.sin(this.heading);
    return [this.x + c * w.x - s * w.y, this.y + s * w.x + c * w.y];
  }

  /**
   * One step. `surfaceAt` gives the road under a point; `grade` is the
   * slope along the car's heading (rise / run, + uphill); `rollFront` the
   * front axle's share of the roll stiffness.
   */
  step(dt: number, c: Controls, line: Driveline, surfaceAt: (x: number, y: number) => Surface, grade = 0, rollFront = CAR.rollFront): void {
    this.steer = c.steer;
    const [left, right] = ackermann(c.steer);
    const steers = [left, right, 0, 0];
    // Loads: static (with the slope), then fore-and-aft and side-to-side
    // transfer from the lagged accelerations.
    const k = Math.min(1, dt / 0.12);
    this.lagX += (this.ax - this.lagX) * k;
    this.lagY += (this.ay - this.lagY) * k;
    const cosine = 1 / Math.hypot(1, grade);
    const staticF = (CAR.mass * G * this.b) / CAR.wheelbase;
    const staticR = (CAR.mass * G * this.a) / CAR.wheelbase;
    const climb = (CAR.mass * G * grade * cosine * CAR.cgHeight) / CAR.wheelbase;
    const pitch = (CAR.mass * this.lagX * CAR.cgHeight) / CAR.wheelbase;
    const roll = (CAR.mass * this.lagY * CAR.cgHeight) / CAR.track;
    const loads = [
      (staticF * cosine) / 2 - (pitch + climb) / 2 - rollFront * roll,
      (staticF * cosine) / 2 - (pitch + climb) / 2 + rollFront * roll,
      (staticR * cosine) / 2 + (pitch + climb) / 2 - (1 - rollFront) * roll,
      (staticR * cosine) / 2 + (pitch + climb) / 2 + (1 - rollFront) * roll,
    ].map((l) => Math.max(0, l));
    // Brakes: 72% front, shared between the sides.
    const front = (c.brake * CAR.brakeTorque * CAR.brakeFront) / 2;
    const rear = (c.brake * CAR.brakeTorque * (1 - CAR.brakeFront)) / 2;
    // Each wheel's tyre force (from its slip so far) and road torque.
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i]!;
      const [wx, wy] = this.wheelAt(i);
      w.surface = surfaceAt(wx, wy);
      w.steer = steers[i]!;
      w.load = loads[i]!;
      const grip = i < 2 ? 1 : CAR.rearGrip;
      const cs = Math.cos(w.steer);
      const sn = Math.sin(w.steer);
      const vx = this.u - this.r * w.y;
      const vy = this.v + this.r * w.x;
      const tyre = this.tyres[i]!;
      w.ground = cs * vx + sn * vy;
      const [fx, fy] = tyre.update(dt, w.ground, -sn * vx + cs * vy, w.omega * TYRE.radius, w.surface, w.load, grip);
      w.fx = fx;
      w.fy = fy;
      w.road = -fx * TYRE.radius;
      w.brake = i < 2 ? front : rear;
      w.capacity = peakMu(w.surface, w.load) * grip * w.load;
      w.slip = Math.hypot(tyre.sx, tyre.sy) / peakSlip(w.surface);
    }
    // The driveline turns its wheels; the others roll free.
    const wanted = (this.u * Math.tan(c.steer)) / CAR.wheelbase;
    line.step(dt, c.throttle, this.wheels, { actual: this.r, wanted, speed: this.u });
    for (const w of this.wheels) {
      if (!w.driven) {
        w.drive = 0;
        w.omega = spin(w.omega, w.road, w.brake, TYRE.inertia, dt);
      }
    }
    // The body.
    let fx = 0;
    let fy = 0;
    let mz = 0;
    for (const w of this.wheels) {
      const cs = Math.cos(w.steer);
      const sn = Math.sin(w.steer);
      const bx = cs * w.fx - sn * w.fy;
      const by = sn * w.fx + cs * w.fy;
      fx += bx;
      fy += by;
      mz += w.x * by - w.y * bx;
    }
    const rolling = CAR.rolling * CAR.mass * G * (this.u / Math.max(Math.abs(this.u), 0.5));
    fx += -CAR.drag * this.u * Math.abs(this.u) - rolling - CAR.mass * G * grade * cosine;
    this.ax = fx / CAR.mass;
    this.ay = fy / CAR.mass;
    const u = this.u + dt * (this.ax + this.v * this.r);
    const v = this.v + dt * (this.ay - this.u * this.r);
    this.u = u;
    this.v = v;
    this.r += (dt * mz) / CAR.yawInertia;
    this.heading += dt * this.r;
    const cs = Math.cos(this.heading);
    const sn = Math.sin(this.heading);
    this.x += dt * (this.u * cs - this.v * sn);
    this.y += dt * (this.u * sn + this.v * cs);
    this.travelled += dt * Math.hypot(this.u, this.v);
  }
}
