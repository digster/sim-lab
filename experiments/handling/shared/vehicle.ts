// What every Vehicle Handling model is, and the pieces they share: the
// planar rigid body (position, heading, and the body's velocities), the
// drive and brake torques, and resistance to motion. Each algorithm's
// model.ts adds what is between the body and the road: nothing (kinematic),
// linear tyres on two axles, the shared tyre on two axles, or on four wheels.

import { CAR, G } from "./car.ts";
import type { Surface } from "./tyre.ts";

export type Params = Record<string, number | boolean | string>;

/** What the driver asks for. */
export interface Controls {
  /** Front wheels' steer angle (rad, + to the left). */
  steer: number;
  /** Pedals and handbrake, 0..1. */
  throttle: number;
  brake: number;
  handbrake: number;
}

/** One wheel (or one axle, for the single-track models), for the view. */
export interface WheelState {
  /** Position in the body frame (m, x forward, y left). */
  x: number;
  y: number;
  steer: number;
  /** Force from the road on the tyre, in the wheel's own frame (N). */
  fx: number;
  fy: number;
  /** Vertical load (N) and the most force the tyre can give now (N). */
  load: number;
  capacity: number;
  /** Combined slip as a share of the slip of peak grip: 1 at the peak, more when sliding. */
  slip: number;
  /** Tyres on this "wheel": 2 for a single-track axle (drawn as two). */
  tyres: number;
}

/** A start: position (m), heading (rad) and speed (m/s). */
export interface Pose {
  x: number;
  y: number;
  heading: number;
  speed: number;
}

export interface Vehicle {
  /** World position (m) and heading (rad). */
  x: number;
  y: number;
  heading: number;
  /** Body velocities: forward and leftward (m/s), and yaw rate (rad/s). */
  u: number;
  v: number;
  r: number;
  /** Body accelerations as an accelerometer reads them (m/s²). */
  ax: number;
  ay: number;
  /** The front wheels' steer angle applied (rad). */
  steer: number;
  wheels: WheelState[];
  /** A model with no tyres says so (its wheels carry no force). */
  readonly tyreless: boolean;
  reset(pose: Pose): void;
  step(dt: number, controls: Controls, surface: Surface, params: Params): void;
}

/** A number parameter, or the fallback. */
export function num(p: Params, name: string, fallback: number): number {
  const value = p[name];
  return typeof value === "number" ? value : fallback;
}

/** The planar rigid body all models share. */
export class Body {
  x = 0;
  y = 0;
  heading = 0;
  u = 0;
  v = 0;
  r = 0;
  ax = 0;
  ay = 0;
  steer = 0;

  place(pose: Pose): void {
    this.x = pose.x;
    this.y = pose.y;
    this.heading = pose.heading;
    this.u = pose.speed;
    this.v = 0;
    this.r = 0;
    this.ax = 0;
    this.ay = 0;
    this.steer = 0;
  }

  /**
   * Advances the body by dt under body-frame forces (fx, fy) and yaw moment
   * mz (semi-implicit Euler):
   *
   *     m (du/dt − v r) = Fx,   m (dv/dt + u r) = Fy,   Iz dr/dt = Mz
   */
  integrate(dt: number, fx: number, fy: number, mz: number): void {
    this.ax = fx / CAR.mass;
    this.ay = fy / CAR.mass;
    const u = this.u + dt * (this.ax + this.v * this.r);
    const v = this.v + dt * (this.ay - this.u * this.r);
    this.u = u;
    this.v = v;
    this.r += (dt * mz) / CAR.yawInertia;
    this.heading += dt * this.r;
    const c = Math.cos(this.heading);
    const s = Math.sin(this.heading);
    this.x += dt * (this.u * c - this.v * s);
    this.y += dt * (this.u * s + this.v * c);
  }

  /** Speed over the ground (m/s). */
  speed(): number {
    return Math.hypot(this.u, this.v);
  }
}

/** Drive torque at the driven wheels (N m, total) for a throttle and wheel speed (rad/s). */
export function driveTorque(throttle: number, wheelSpeed: number): number {
  if (throttle <= 0) return wheelSpeed > 0.5 ? -CAR.engineBraking : 0;
  return throttle * Math.min(CAR.driveTorque, CAR.drivePower / Math.max(Math.abs(wheelSpeed), 1));
}

/** Drive force (N) for the models without wheels: the torque at the rolling radius. */
export function driveForce(throttle: number, speed: number, radius: number): number {
  return driveTorque(throttle, speed / radius) / radius;
}

/** Air drag and rolling resistance on the body (N, along x). */
export function resistance(u: number): number {
  const rolling = CAR.rolling * CAR.mass * G * (u / Math.max(Math.abs(u), 0.5));
  return -CAR.drag * u * Math.abs(u) - rolling;
}

/**
 * A wheel's spin after dt: drive torque and the road's torque speed it up
 * or slow it down, and the brake takes away up to its torque, but never
 * turns the wheel backwards: friction that can hold the wheel still does.
 */
export function spin(omega: number, torque: number, brake: number, inertia: number, dt: number): number {
  const free = omega + (dt * torque) / inertia;
  const grip = (dt * brake) / inertia;
  if (Math.abs(free) <= grip) return 0;
  return free - Math.sign(free) * grip;
}

/** The brake torques (N m) on one front and one rear wheel for the pedals. */
export function brakeTorques(c: Controls): [number, number] {
  const front = (c.brake * CAR.brakeTorque * CAR.brakeFront) / 2;
  const rear = (c.brake * CAR.brakeTorque * (1 - CAR.brakeFront)) / 2 + (c.handbrake * CAR.handbrakeTorque) / 2;
  return [front, rear];
}

/** The angles of the left and right front wheels for a steer angle: Ackermann geometry, the inner wheel turned more. */
export function ackermann(steer: number): [number, number] {
  if (Math.abs(steer) < 1e-6) return [steer, steer];
  const radius = CAR.wheelbase / Math.tan(steer);
  return [Math.atan(CAR.wheelbase / (radius - CAR.track / 2)), Math.atan(CAR.wheelbase / (radius + CAR.track / 2))];
}
