// What every Game Car Physics car shares: its size and mass, its springs,
// what the driver does (keys or the scripted lap), and what a model must
// offer the loop and the view.
//
// Axes: the world has y up; a car's own axes are x forward, y up, z right.

import { type Quat, type V3 } from "./math.ts";
import { along, type Ground, LAP, locate } from "./terrain.ts";

export const G = 9.81;

export const CAR = {
  /** The body (sprung) and each wheel (kg); the body's size (m) for its inertia and drawing. */
  body: 1240,
  wheel: 40,
  size: [4.4, 0.8, 1.8] as V3,
  /** Wheels: radius, width (m); where the suspension is mounted, in the body's axes: front and rear, ± half the track. */
  radius: 0.31,
  width: 0.22,
  front: 1.25,
  rear: -1.35,
  halfTrack: 0.775,
  mountHeight: 0,
  /** Suspension: length at zero force from mount to wheel centre (m), spring (N/m) and damper (N s/m) per corner, and how far it can extend or compress (m). */
  rest: 0.34,
  spring: 30000,
  damper: 2100,
  travel: 0.25,
  /** Drive at the rear wheels: torque (N m) and power (W) limits; brakes (N m, all four, 70% front); grip. */
  driveTorque: 2600,
  drivePower: 120000,
  brakeTorque: 6000,
  brakeFront: 0.7,
  grip: 1.0,
  /** Steering lock (rad) and rate (rad/s). */
  lock: (32 * Math.PI) / 180,
  steerRate: 1.2,
};

/** The four mounts in the body's axes: front left, front right, rear left, rear right. */
export const MOUNTS: V3[] = [
  [CAR.front, CAR.mountHeight, -CAR.halfTrack],
  [CAR.front, CAR.mountHeight, CAR.halfTrack],
  [CAR.rear, CAR.mountHeight, -CAR.halfTrack],
  [CAR.rear, CAR.mountHeight, CAR.halfTrack],
];

/**
 * The body's shell in its own axes, as boxes [x0, y0, z0, x1, y1, z1]: the
 * body from its sills (0.30 m above the ground at rest) to its waist, and
 * the cabin on it. The view draws them; the hull (hull.ts) meets the
 * ground at their corners when the car bottoms out or rolls over.
 */
export const SHELL = {
  body: [-2.2, -0.25, -0.9, 2.2, 0.3, 0.9],
  cabin: [-1.2, 0.3, -0.8, 0.9, 0.75, 0.8],
} as const;

/** How far the springs sag at rest under the body: its weight over four springs. */
export const SAG = (CAR.body * G) / (4 * CAR.spring);

/** The body's height above flat ground at rest. */
export const RIDE = -CAR.mountHeight + CAR.rest - SAG + CAR.radius;

export interface Controls {
  /** −1 (full left) to 1 (full right) of the steering lock; 0 to 1 throttle, brake, handbrake. */
  steer: number;
  throttle: number;
  brake: number;
  handbrake: number;
}

/** A wheel, as the view draws it: its centre, its orientation (its axle along its z), whether it touches the ground, and how far it slips (0 to 1+). */
export interface WheelPose {
  x: V3;
  q: Quat;
  contact: boolean;
  slip: number;
}

/** A car model as the loop and view see it. */
export interface Car3D {
  /** Places the car at rest on the ground at (x, z), heading (rad, 0 = +x, + anticlockwise from above), moving at a speed (m/s). */
  reset(x: number, z: number, heading: number, speed: number, ground: Ground): void;
  step(dt: number, c: Controls, ground: Ground): void;
  /** The body's position and orientation. */
  pose(): { x: V3; q: Quat };
  wheels(): WheelPose[];
  /** Speed (m/s) along the body's heading, and the heading (rad). */
  speed(): number;
  heading(): number;
  /** Lines for the panel. */
  info(): string[];
}

/**
 * The scripted lap: pure pursuit along the circuit's centre line, and a
 * speed target from the curvature (the ends at 0.55 g, braking for them
 * from 35 m out; 80 km/h on the straights, so the ramp jumps and the kerb
 * bites).
 */
export class Driver {
  along = 0;
  steer = 0;

  controls(dt: number, x: number, z: number, heading: number, speed: number): Controls {
    this.along = locate(x, z).s;
    if (this.along > LAP - 1) this.along -= LAP;
    const ahead = 4 + 0.6 * Math.max(speed, 0);
    const target = along(this.along + ahead);
    // The target's bearing in the car's frame (heading anticlockwise from above: forward (cos, 0, −sin)).
    const dx = target.x - x;
    const dz = target.z - z;
    const fx = Math.cos(heading);
    const fz = -Math.sin(heading);
    const forward = dx * fx + dz * fz;
    const right = dx * -fz + dz * fx;
    const alpha = Math.atan2(right, forward);
    const angle = Math.atan((2 * (CAR.front - CAR.rear) * Math.sin(alpha)) / ahead);
    const wanted = Math.max(-1, Math.min(1, angle / CAR.lock));
    this.steer += Math.max(-dt * 2, Math.min(dt * 2, wanted - this.steer));
    const s = locate(x, z);
    const ends = s.part === "east" || s.part === "west";
    const corner = Math.sqrt(0.55 * G * 40);
    const goal = ends ? corner : 80 / 3.6;
    // Brake for the ends a little before them.
    const next = locate(along(this.along + 35).x, along(this.along + 35).z).part;
    const target2 = next === "east" || next === "west" ? Math.min(goal, corner) : goal;
    const e = target2 - speed;
    return { steer: this.steer, throttle: e > 0 ? Math.min(1, 0.3 + 0.5 * e) : 0, brake: e < -1 ? Math.min(1, -0.25 * e) : 0, handbrake: 0 };
  }
}

/** The keys: W A S D or the arrows, Space for the handbrake. Steering eases towards the key's lock. */
export function keyControls(keys: ReadonlySet<string>, last: Controls, dt: number): Controls {
  const left = keys.has("KeyA") || keys.has("ArrowLeft");
  const right = keys.has("KeyD") || keys.has("ArrowRight");
  const wanted = (right ? 1 : 0) - (left ? 1 : 0);
  const rate = (CAR.steerRate / CAR.lock) * dt;
  return {
    steer: last.steer + Math.max(-rate, Math.min(rate, wanted - last.steer)),
    throttle: keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0,
    brake: keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0,
    handbrake: keys.has("Space") ? 1 : 0,
  };
}

/** The drive force (N) the rear wheels can give at a speed: the torque limit, then the power limit. */
export function driveForce(speed: number): number {
  return Math.min(CAR.driveTorque / CAR.radius, CAR.drivePower / Math.max(Math.abs(speed), 1));
}
