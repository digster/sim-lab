// Arcade: the car is a point with a heading and a speed, glued to the
// ground. The throttle and brakes change the speed; the steering turns the
// heading at the rate a car's front wheels would on a bicycle model, v tan δ
// / L, but never faster than the grip allows (v ω ≤ μ g: past that it
// simply turns less, a built-in understeer). Its height and tilt are the
// ground's under it; its wheels are drawn at fixed places.
//
// Nothing slides, nothing flies, nothing is stored but four numbers: it
// cannot spin or jump, and never surprises the player. Most racing games
// before the mid-1990s, and many since, are built on something like it.

import { CAR, type Car3D, type Controls, driveForce, G, RIDE, type WheelPose } from "../shared/car.ts";
import { axisAngle, headingUp, qmul, type Quat, rotate, type V3 } from "../shared/math.ts";
import type { Params } from "../shared/params.ts";
import type { Ground } from "../shared/terrain.ts";

export class Arcade implements Car3D {
  x = 0;
  z = 0;
  psi = 0;
  u = 0;
  private steer = 0;
  /** The turn rate the front wheels ask for, and the one the grip allows (rad/s, + clockwise from above: to the right). */
  private asked = 0;
  private rate = 0;
  private y = 0;
  private up: V3 = [0, 1, 0];
  private spin = 0;

  reset(x: number, z: number, heading: number, speed: number, ground: Ground): void {
    Object.assign(this, { x, z, psi: heading, u: speed, steer: 0, asked: 0, rate: 0, spin: 0 });
    this.settle(ground);
  }

  /**
   * Height and tilt from the ground under the four wheels: the mean height,
   * pitched by the front's against the rear's, rolled by the left's against
   * the right's (the ground's own normal at one point is meaningless on a
   * kerb's edge).
   */
  private settle(ground: Ground): void {
    const fx = Math.cos(this.psi);
    const fz = -Math.sin(this.psi);
    const at = (along: number, right: number): number => ground.height(this.x + fx * along - fz * right, this.z + fz * along + fx * right);
    const fl = at(CAR.front, -CAR.halfTrack);
    const fr = at(CAR.front, CAR.halfTrack);
    const rl = at(CAR.rear, -CAR.halfTrack);
    const rr = at(CAR.rear, CAR.halfTrack);
    this.y = (fl + fr + rl + rr) / 4 + RIDE;
    const pitch = ((fl + fr - rl - rr) / 2) / (CAR.front - CAR.rear);
    const roll = ((fr + rr - fl - rl) / 2) / (2 * CAR.halfTrack);
    // Up: tilted forwards by the pitch and sideways by the roll, in the world's axes.
    const rx = -fz;
    const rz = fx;
    this.up = [-pitch * fx - roll * rx, 1, -pitch * fz - roll * rz];
  }

  step(dt: number, c: Controls, ground: Ground): void {
    const L = CAR.front - CAR.rear;
    this.steer = c.steer * CAR.lock;
    // Speed: drive, brakes, drag and rolling resistance; it stops rather than reverses under braking.
    const mass = CAR.body + 4 * CAR.wheel;
    let a = (c.throttle * driveForce(this.u)) / mass - 0.42 * this.u * Math.abs(this.u) / mass - 0.012 * G * Math.sign(this.u);
    const brake = Math.min(1, c.brake + c.handbrake) * 0.9 * G;
    if (brake > 0) a -= brake * Math.sign(this.u);
    const u = this.u + a * dt;
    this.u = Math.sign(u) !== Math.sign(this.u) && this.u !== 0 && c.throttle === 0 ? 0 : u;
    if (c.throttle > 0 && this.u < 0) this.u = 0;
    // Turning: the bicycle's rate, capped by grip.
    this.asked = (this.u * Math.tan(this.steer)) / L;
    const most = (CAR.grip * G) / Math.max(Math.abs(this.u), 0.1);
    this.rate = Math.max(-most, Math.min(most, this.asked));
    this.psi -= this.rate * dt;
    this.x += Math.cos(this.psi) * this.u * dt;
    this.z -= Math.sin(this.psi) * this.u * dt;
    this.spin += (this.u / CAR.radius) * dt;
    this.settle(ground);
  }

  pose(): { x: V3; q: Quat } {
    return { x: [this.x, this.y, this.z], q: headingUp(this.psi, this.up) };
  }

  wheels(): WheelPose[] {
    const { x, q } = this.pose();
    const spin = axisAngle([0, 0, 1], -this.spin);
    return [
      [CAR.front, -CAR.halfTrack, this.steer],
      [CAR.front, CAR.halfTrack, this.steer],
      [CAR.rear, -CAR.halfTrack, 0],
      [CAR.rear, CAR.halfTrack, 0],
    ].map(([fx, fz, st]) => {
      const local: V3 = [fx!, RIDE - CAR.radius, fz!];
      const p = rotate(q, [local[0], -local[1], local[2]]);
      const turn = axisAngle([0, 1, 0], -st!);
      return { x: [x[0] + p[0], x[1] + p[1], x[2] + p[2]], q: qmul(q, qmul(turn, spin)), contact: true, slip: 0 };
    });
  }

  speed(): number {
    return this.u;
  }

  heading(): number {
    return this.psi;
  }

  info(): string[] {
    const deg = (r: number): string => `${Math.abs((r * 180) / Math.PI).toFixed(0)}°/s`;
    const held = Math.abs(this.asked) > Math.abs(this.rate) + 1e-9;
    const turning = Math.abs(this.rate) < 0.005 ? "straight ahead" : `turning ${deg(this.rate)} ${this.rate > 0 ? "right" : "left"}${held ? `, grip-limited (wheels ask ${deg(this.asked)})` : ""}`;
    return [turning, "glued to the ground: it cannot slide, spin or fly"];
  }
}

export function make(_params: Params = {}): Arcade {
  return new Arcade();
}
