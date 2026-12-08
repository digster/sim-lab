// The raycast vehicle with a tyre model: the same body on the same rays
// (../shared/rays.ts), but each wheel now spins, with its own inertia, and
// its tyre's force comes from how it slips, through the Magic Formula of
// the Tyre Models experiment (../shared/tyre.ts: combined slip, load
// sensitivity, and the relaxation lag that lets a car stand still). The
// engine and automatic gearbox of the drivetrain experiments
// (../shared/autobox.ts) drive the front, rear or all four wheels through
// open differentials (and a 40 : 60 centre one).
//
// For each wheel, each step: the ray gives its load; the contact point's
// velocity in the wheel's frame and the wheel's rim speed give its slips;
// the tyre gives its force, applied to the body at the contact; and the
// wheel spins up or down under the drive, the brakes and the tyre's torque
// back on it. So the car can spin its wheels off the line, lock them
// under brakes, slide its tail out under power, and drift.
//
// The body meets the ground itself too (../shared/hull.ts), at the corners
// of its shell, as the raycast vehicle's does: without it a car that rolled
// over fell through the ground.

import { AutoBox, FINAL } from "../shared/autobox.ts";
import { CAR, type Car3D, type Controls, G, MOUNTS, RIDE, type WheelPose } from "../shared/car.ts";
import { axisAngle, dot, headingUp, madd, qmul, type Quat, scale, type V3 } from "../shared/math.ts";
import type { Params } from "../shared/params.ts";
import { cast, type Contact, groundFrame, springForce } from "../shared/rays.ts";
import { Hull } from "../shared/hull.ts";
import { Body } from "../shared/rigid.ts";
import { footprint, type Ground } from "../shared/terrain.ts";
import { RPM } from "../shared/powertrain.ts";
import { peakSlip, surface, TYRE, TyreSlip } from "../shared/tyre.ts";

const DRY = surface("Dry");
/** A wheel's inertia, with its share of the drive train (kg m²). */
const INERTIA = TYRE.inertia + 0.3;

/** A wheel's spin after dt under a torque, with a brake that never turns it backwards. */
function spin(omega: number, torque: number, brake: number, dt: number): number {
  const free = omega + (dt * torque) / INERTIA;
  const grip = (dt * brake) / INERTIA;
  if (Math.abs(free) <= grip) return 0;
  return free - Math.sign(free) * grip;
}

export type Layout = "Front" | "Rear" | "All";

export class RaycastTyres implements Car3D {
  readonly body = Body.box(CAR.body, ...CAR.size);
  readonly hull = new Hull();
  readonly fan: boolean;
  readonly layout: Layout;
  readonly box = new AutoBox();
  private lengths = [CAR.rest, CAR.rest, CAR.rest, CAR.rest];
  private contacts: Contact[] = [];
  private tyres = [0, 1, 2, 3].map(() => new TyreSlip());
  omega = [0, 0, 0, 0];
  private angles = [0, 0, 0, 0];
  private slips = [0, 0, 0, 0];
  private loads = [0, 0, 0, 0];
  private steerAngle = 0;

  constructor(fan: boolean, layout: Layout) {
    this.fan = fan;
    this.layout = layout;
  }

  reset(x: number, z: number, heading: number, speed: number, ground: Ground): void {
    const b = this.body;
    // Tilted to the ground, at its ride height along the ground's normal.
    const n = footprint(ground, x, z, heading);
    b.q = headingUp(heading, n);
    b.x = madd([x, ground.height(x, z), z], n, RIDE + 0.02);
    b.v = scale(b.axis([1, 0, 0]), speed);
    b.w = [0, 0, 0];
    this.lengths = [CAR.rest, CAR.rest, CAR.rest, CAR.rest];
    this.omega = [0, 1, 2, 3].map(() => speed / CAR.radius);
    for (const t of this.tyres) t.reset();
    this.hull.touching = 0;
    this.box.reset((speed / CAR.radius) * FINAL);
    this.contacts = [0, 1, 2, 3].map((i) => cast(b, i, 0, this.fan, ground));
  }

  /** The share of the gearbox's torque each wheel gets (open differentials; 40 : 60 between the axles). */
  private shares(): number[] {
    if (this.layout === "Front") return [0.5, 0.5, 0, 0];
    if (this.layout === "Rear") return [0, 0, 0.5, 0.5];
    return [0.2, 0.2, 0.3, 0.3];
  }

  step(dt: number, c: Controls, ground: Ground): void {
    const b = this.body;
    this.steerAngle = c.steer * CAR.lock;
    this.contacts = [0, 1, 2, 3].map((i) => cast(b, i, i < 2 ? this.steerAngle : 0, this.fan, ground));
    const up = b.axis([0, 1, 0]);
    // The gearbox turns at its driven wheels' average speed.
    const shares = this.shares();
    const shaft = shares.reduce((s, k, i) => s + k * this.omega[i]!, 0) * FINAL;
    const speed = dot(b.v, b.axis([1, 0, 0]));
    const torque = this.box.step(dt, c.throttle, shaft, (speed / CAR.radius) * FINAL) * FINAL;
    this.contacts.forEach((ct, i) => {
      const rate = (ct.length - this.lengths[i]!) / dt;
      this.lengths[i] = ct.length;
      const spring = ct.touching ? springForce(ct.length, rate) : 0;
      if (spring > 0) b.push(scale(up, spring), b.toWorld(MOUNTS[i]!));
      const load = spring > 0 ? spring + CAR.wheel * G : 0;
      this.loads[i] = load;
      // The tyre: its slips from the contact point's velocity and the rim's.
      let fx = 0;
      let fy = 0;
      if (load > 0) {
        const { forward, right } = groundFrame(ct);
        const v = b.velocityAt(ct.point);
        // The tyre's y is to the left; the contact frame's `right` is to the right.
        [fx, fy] = this.tyres[i]!.update(dt, dot(v, forward), -dot(v, right), this.omega[i]! * CAR.radius, DRY, load, CAR.grip);
        b.push(madd(scale(forward, fx), right, -fy), ct.point);
        this.slips[i] = Math.hypot(this.tyres[i]!.sx, this.tyres[i]!.sy) / peakSlip(DRY);
      } else {
        this.tyres[i]!.reset();
        this.slips[i] = 0;
      }
      // The wheel's spin: drive, the tyre's force back on it, the brakes (the handbrake on the rear).
      const brake = (c.brake * CAR.brakeTorque * (i < 2 ? CAR.brakeFront : 1 - CAR.brakeFront)) / 2 + (i >= 2 ? c.handbrake * 2500 : 0);
      this.omega[i] = spin(this.omega[i]!, shares[i]! * torque - fx * CAR.radius, brake, dt);
      this.angles[i] = this.angles[i]! + this.omega[i]! * dt;
    });
    b.push(scale(b.v, -0.42 * Math.hypot(...b.v)));
    b.accelerate(dt);
    // The body's own contacts with the ground, then the motion, then out of the ground.
    this.hull.collide(b, ground);
    b.move(dt);
    this.hull.separate(b, ground, dt);
  }

  pose(): { x: V3; q: Quat } {
    return { x: this.body.x, q: this.body.q };
  }

  wheels(): WheelPose[] {
    return this.contacts.map((ct, i) => {
      const turn = axisAngle([0, 1, 0], -(i < 2 ? this.steerAngle : 0));
      return { x: ct.centre, q: qmul(this.body.q, qmul(turn, axisAngle([0, 0, 1], -this.angles[i]!))), contact: ct.touching, slip: Math.max(0, this.slips[i]! - 0.7) * 2 };
    });
  }

  speed(): number {
    return dot(this.body.v, this.body.axis([1, 0, 0]));
  }

  heading(): number {
    const f = this.body.axis([1, 0, 0]);
    return Math.atan2(-f[2], f[0]);
  }

  info(): string[] {
    const rims = this.omega.map((w) => Math.round(w * CAR.radius * 3.6)).join(" / ");
    const lines = [`${this.layout.toLowerCase()}-wheel drive, ${this.box.gear()} at ${Math.round(this.box.engine.omega * RPM)} rpm`, `wheels at ${rims} km/h, slip ${this.slips.map((s) => Math.round(s * 100)).join(" / ")}% of peak`];
    const body = this.hull.describe(this.body);
    if (body !== null) lines.push(body);
    return lines;
  }
}

export function make(params: Params = {}): RaycastTyres {
  const layout: Layout = params.drive === "Front" ? "Front" : params.drive === "All" ? "All" : "Rear";
  return new RaycastTyres(params.rays === "A fan of rays", layout);
}
