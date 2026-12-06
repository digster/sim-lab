/// <reference path="../../../sdk/web/simlab.d.ts" />
// The driver: a script until you take over. Every sketch opens with the car
// already running a manoeuvre; the first driving key (W A S D or the arrows,
// Space for the handbrake) or a press on the road hands it to you, and R
// gives it back to the script.
//
// The scripted driver steers by pure pursuit: it aims the car at a point a
// little way along the path (further at speed) and turns the front wheels
// as a bicycle would need to reach it, δ = atan(2 L sin α / Ld). It holds
// speed with a PI controller on the pedals. The open-loop tests (step steer,
// sine with dwell, lift-off) instead set the steering by the clock, so
// every model gets exactly the same input.
//
// Keys are on or off, so the steering moves at a limited rate, and its lock
// shrinks with speed, as a driver's would; holding the pointer gives analog
// control (across: steering; above or below the middle: throttle or brake).

import { CAR, G } from "./car.ts";
import { TYRE } from "./tyre.ts";
import type { Course } from "./course.ts";
import type { Controls, Vehicle } from "./vehicle.ts";

export const MANOEUVRES = ["Skidpad", "Step steer", "Lane change", "Sine with dwell", "Lift off in a turn", "Circuit"] as const;

const DEG = Math.PI / 180;
const DRIVING_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"]);

/** Pure pursuit's lookahead (m, plus m per m/s), and the integral gain on the distance from the path (rad per m s). */
export const LOOKAHEAD = { base: 2, perSpeed: 0.3, integral: 0.02 };

/** Timing of the open-loop tests (s). */
export const STEP_AT = 1.5;
export const STEP_HOLD = 4;
export const SINE = { start: 1, frequency: 0.7, dwell: 0.5 };
export const LIFT_AT = 6;

/** The sine-with-dwell steering at time t (rad), amplitude A: three quarters of a 0.7 Hz sine, half a second held at its second peak, then the last quarter. */
export function sineWithDwell(t: number, amplitude: number): number {
  const tau = t - SINE.start;
  const quarter = 0.25 / SINE.frequency;
  if (tau <= 0) return 0;
  if (tau < 3 * quarter) return amplitude * Math.sin(2 * Math.PI * SINE.frequency * tau);
  if (tau < 3 * quarter + SINE.dwell) return -amplitude;
  const rest = tau - SINE.dwell;
  if (rest < 4 * quarter) return amplitude * Math.sin(2 * Math.PI * SINE.frequency * rest);
  return 0;
}

/** When the sine with dwell's steering ends (s from the start). */
export const SINE_END = SINE.start + 1 / SINE.frequency + SINE.dwell;

export class Driver {
  /** True once a key or the pointer has taken over. */
  manual = false;
  /** Seconds since the manoeuvre started. */
  time = 0;
  /** The steer angle the driver has applied (rad). */
  steer = 0;
  /** Where the car is along the path (m), for the next search. */
  along = Number.NaN;
  /** The pursuit target, for the view. */
  target: [number, number] | null = null;
  /** The script is over: the sketch starts it again. */
  finished = false;
  /** The run ended in a spin. */
  spun = false;
  private integral = 0;
  /** The integral of the distance from the path (rad of steer). */
  private crossTrack = 0;
  private heldSteer: number | null = null;
  private pointer: { x: number; y: number; w: number; h: number } | null = null;

  reset(): void {
    this.manual = false;
    this.time = 0;
    this.steer = 0;
    this.along = Number.NaN;
    this.target = null;
    this.finished = false;
    this.spun = false;
    this.integral = 0;
    this.crossTrack = 0;
    this.heldSteer = null;
    this.pointer = null;
  }

  /** A key went down: driving keys hand the car over. */
  key(code: string): void {
    if (DRIVING_KEYS.has(code)) this.manual = true;
  }

  /** The pointer, pressed (or dragged) at (x, y) on a w × h view, or released (null). */
  press(at: { x: number; y: number; w: number; h: number } | null): void {
    this.pointer = at;
    if (at) this.manual = true;
  }

  /** The steering lock a driver would use at this speed: full at parking speeds, a few degrees on the motorway. */
  static lock(speed: number): number {
    return Math.min(CAR.maxSteer, Math.max(3 * DEG, Math.atan((CAR.wheelbase * 25) / Math.max(speed * speed, 1))));
  }

  /** Moves the applied steer towards a target at the steering rate (faster when returning to centre). */
  private turn(target: number, dt: number): number {
    const rate = CAR.steerRate * (Math.abs(target) < Math.abs(this.steer) ? 1.5 : 1) * dt;
    this.steer += Math.max(-rate, Math.min(rate, target - this.steer));
    return this.steer;
  }

  /**
   * Pure pursuit towards the course's path, plus a little integral action
   * on the distance from it (as a driver adds steering while the car runs
   * wide); returns the steer target (rad).
   */
  private pursue(car: Vehicle, course: Course, dt: number): number {
    const speed = Math.max(Math.abs(car.u), 1);
    const rx = car.x - CAR.b * Math.cos(car.heading);
    const ry = car.y - CAR.b * Math.sin(car.heading);
    this.along = course.path.nearest(rx, ry, this.along);
    const lookahead = LOOKAHEAD.base + LOOKAHEAD.perSpeed * speed;
    const [tx, ty] = course.path.at(this.along + lookahead);
    this.target = [tx, ty];
    // Signed distance from the path (+ to its left).
    const [px, py] = course.path.at(this.along);
    const [qx, qy] = course.path.at(this.along + 1);
    const len = Math.hypot(qx - px, qy - py) || 1;
    const across = ((qx - px) * (ry - py) - (qy - py) * (rx - px)) / len;
    this.crossTrack = Math.max(-0.1, Math.min(0.1, this.crossTrack - LOOKAHEAD.integral * across * dt));
    const alpha = Math.atan2(ty - ry, tx - rx) - car.heading;
    return Math.atan((2 * CAR.wheelbase * Math.sin(alpha)) / lookahead) + this.crossTrack;
  }

  /**
   * Pedals for a target speed (PI on the speed error), driven as a careful
   * driver would: braking no harder than 0.7 μg needs (so the wheels do not
   * lock), and easing off the throttle as the driven wheels near the slip of
   * peak grip (so they do not spin up).
   */
  private pedals(car: Vehicle, target: number, dt: number, mu: number): [number, number] {
    const e = target - car.u;
    this.integral = Math.max(-0.5, Math.min(0.5, this.integral + 0.3 * e * dt));
    const command = 0.6 * e + this.integral;
    let driven = 0;
    for (const w of car.wheels) if (w.x < 0) driven = Math.max(driven, w.slip);
    const throttle = Math.max(0, Math.min(1, command)) * Math.max(0, Math.min(1, 1.6 - driven));
    const brakeLimit = (0.7 * mu * G * CAR.mass * TYRE.radius) / CAR.brakeTorque;
    return [throttle, command < -0.05 ? Math.min(brakeLimit, -0.5 * command) : 0];
  }

  /** The controls for this step. */
  controls(dt: number, car: Vehicle, course: Course, manoeuvre: string, params: { stepSteer: number; sineAmplitude: number; mu: number }, keys: ReadonlySet<string>): Controls {
    this.time += dt;
    if (this.manual) return this.byHand(dt, car, keys);
    const t = this.time;
    let steer: number;
    let throttle: number;
    let brake: number;
    // Speed: the target half a second ahead, so braking starts before the
    // corner rather than in it. Then steering by the clock or by pursuit.
    this.along = course.path.nearest(car.x, car.y, this.along);
    [throttle, brake] = this.pedals(car, course.speed(this.along + 0.5 * Math.max(car.u, 0), t), dt, params.mu);
    switch (manoeuvre) {
      case "Step steer":
        steer = t < STEP_AT ? this.pursue(car, course, dt) : params.stepSteer;
        if (t > STEP_AT + STEP_HOLD) this.finished = true;
        return { steer: this.turn(steer, dt), throttle, brake, handbrake: 0 };
      case "Sine with dwell":
        // Pursuit until the test, then the steering by the clock with the
        // throttle released, as the standard's test is driven.
        if (t < SINE.start) steer = this.pursue(car, course, dt);
        else {
          steer = sineWithDwell(t, params.sineAmplitude);
          throttle = 0;
          brake = 0;
        }
        if (t > SINE_END + 3) this.finished = true;
        // The test's steering is a robot's: no rate limit.
        this.steer = steer;
        return { steer, throttle, brake, handbrake: 0 };
      case "Lift off in a turn":
        if (t < LIFT_AT) steer = this.pursue(car, course, dt);
        else {
          // Lift: throttle shut, steering held where it was.
          this.heldSteer ??= this.steer;
          steer = this.heldSteer;
          throttle = 0;
          brake = 0;
        }
        if (t > LIFT_AT + 3) this.finished = true;
        return { steer: this.turn(steer, dt), throttle, brake, handbrake: 0 };
      default:
        steer = this.pursue(car, course, dt);
        if (manoeuvre === "Skidpad") {
          // Over when the car runs 10 m wide of the circle, or after a minute.
          const off = Math.abs(Math.hypot(car.x, car.y - 40) - 40);
          if (off > 10 || t > 60) this.finished = true;
        }
        if (manoeuvre === "Lane change" && car.x > 150) this.finished = true;
        // Spun (sideslip past 25°): this run is over.
        if (manoeuvre !== "Skidpad" && Math.abs(Math.atan2(car.v, Math.abs(car.u))) > 0.44) {
          this.spun = true;
          this.finished = true;
        }
        return { steer: this.turn(steer, dt), throttle, brake, handbrake: 0 };
    }
  }

  /** The controls from the keys, or the pointer while it is held. */
  private byHand(dt: number, car: Vehicle, keys: ReadonlySet<string>): Controls {
    const lock = Driver.lock(Math.hypot(car.u, car.v));
    if (this.pointer) {
      const { x, y, w, h } = this.pointer;
      const across = Math.max(-1, Math.min(1, (x - w / 2) / (w * 0.4)));
      const up = Math.max(-1, Math.min(1, (h / 2 - y) / (h * 0.35)));
      return { steer: this.turn(-across * lock, dt), throttle: Math.max(0, up), brake: Math.max(0, -up), handbrake: keys.has("Space") ? 1 : 0 };
    }
    const left = keys.has("KeyA") || keys.has("ArrowLeft");
    const right = keys.has("KeyD") || keys.has("ArrowRight");
    const target = (left ? lock : 0) - (right ? lock : 0);
    return {
      steer: this.turn(target, dt),
      throttle: keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0,
      brake: keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0,
      handbrake: keys.has("Space") ? 1 : 0,
    };
  }
}

/** The lateral acceleration (m/s²) a speed and steer would give with no tyre slip at all. */
export function kinematicLateral(speed: number, steer: number): number {
  return (speed * speed * Math.tan(steer)) / CAR.wheelbase;
}
