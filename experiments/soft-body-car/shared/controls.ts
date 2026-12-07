// What the driver does: the keys (W A S D or the arrows, Space for the
// handbrake), or the scripted driver of each run, who holds a line and a
// speed and does not brake for the wall: these are crash tests.

import type { Run } from "./course.ts";
import type { V3 } from "./nodebeam.ts";

export interface Controls {
  /** −1 (full left) to 1 (full right); 0 to 1 throttle, brake, handbrake. */
  steer: number;
  throttle: number;
  brake: number;
  handbrake: number;
}

export const IDLE: Controls = { steer: 0, throttle: 0, brake: 0, handbrake: 0 };

/** The keys; steering eases towards the key's lock at 2 a second, less at speed. */
export function keyControls(keys: ReadonlySet<string>, last: Controls, dt: number, speed: number): Controls {
  const left = keys.has("KeyA") || keys.has("ArrowLeft");
  const right = keys.has("KeyD") || keys.has("ArrowRight");
  const lock = 1 / (1 + Math.max(0, speed - 8) / 12);
  const wanted = ((right ? 1 : 0) - (left ? 1 : 0)) * lock;
  const rate = 2 * dt;
  return {
    steer: last.steer + Math.max(-rate, Math.min(rate, wanted - last.steer)),
    throttle: keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0,
    brake: keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0,
    handbrake: keys.has("Space") ? 1 : 0,
  };
}

/**
 * The scripted driver: pure pursuit of a point a little ahead on the run's
 * line (a straight line along x, or for the free drive a circle), and the
 * throttle to hold the run's speed.
 */
export class Driver {
  private steer = 0;
  private readonly run: Run;

  constructor(run: Run) {
    this.run = run;
  }

  /**
   * The controls for the car where it is: once it has crashed, the driver
   * brakes, or for a run that drives on, lets go of the wheel and holds the
   * speed; while no wheel touches the ground, the driver lifts off (so the
   * wheels do not land spinning).
   */
  controls(dt: number, centre: V3, forward: V3, speed: number, crashed = false, airborne = false): Controls {
    if (crashed && !this.run.drivesOn) return { steer: this.steer, throttle: 0, brake: 1, handbrake: 0 };
    if (crashed) {
      this.steer += Math.max(-2 * dt, Math.min(2 * dt, -this.steer));
      const gap = 30 / 3.6 - speed;
      return { steer: this.steer, throttle: gap > 0 ? Math.min(1, 0.2 + 0.4 * gap) : 0, brake: 0, handbrake: 0 };
    }
    const look = 6 + 0.5 * Math.max(0, speed);
    let tx: number;
    let tz: number;
    if (this.run.circle) {
      const [cx, cz, r] = this.run.circle;
      // The circle's point a little ahead, going round anticlockwise seen from above (turning left).
      const angle = Math.atan2(centre[2] - cz, centre[0] - cx) - look / r;
      tx = cx + r * Math.cos(angle);
      tz = cz + r * Math.sin(angle);
    } else {
      tx = centre[0] + look;
      tz = this.run.line;
    }
    const dx = tx - centre[0];
    const dz = tz - centre[2];
    const f = Math.hypot(forward[0], forward[2]) || 1;
    const fx = forward[0] / f;
    const fz = forward[2] / f;
    // The target's bearing: + to the right (the car's right is (−fz, fx) in x, z).
    const alpha = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
    const wanted = Math.max(-1, Math.min(1, Math.atan((2 * 2.7 * Math.sin(alpha)) / look) / 0.3));
    this.steer += Math.max(-2 * dt, Math.min(2 * dt, wanted - this.steer));
    const error = this.run.speed - speed;
    return {
      steer: this.steer,
      throttle: error > 0 && !airborne ? Math.min(1, 0.2 + 0.4 * error) : 0,
      brake: error < -2 ? Math.min(1, -0.2 * error) : 0,
      handbrake: 0,
    };
  }
}
