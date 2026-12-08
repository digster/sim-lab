// The raycast vehicle: one rigid body on four suspension rays
// (../shared/rays.ts), the way most driving games are built. The wheels
// have no mass and no spin of their own; each is a point of contact that
// pushes the body up (its spring and damper) and holds it by friction.
//
// Friction is a pair of impulses at each contact, worked out each step:
//
//   sideways  whatever impulse stops the contact point sliding sideways
//             (the body's effective mass there times its sideways speed)
//   along     the drive force (rear wheels), or the brakes' impulse up to
//             what stops the point; the handbrake locks the rear wheels
//
// both together kept inside the friction circle, μ times the wheel's load
// times the step. Four passes over the wheels (sequential impulses) let
// each contact see what the others did. A wheel holds until its circle is
// full, then slides: no slip curve, no tyre.
//
// The body meets the ground itself too (../shared/hull.ts), at the corners
// of its shell: only when it bottoms out or rolls over, but without it a
// car on its side or roof, its rays pointing away from the ground, fell
// through it.

import { CAR, type Car3D, type Controls, driveForce, G, MOUNTS, RIDE, type WheelPose } from "../shared/car.ts";
import { axisAngle, dot, headingUp, madd, qmul, type Quat, scale, type V3 } from "../shared/math.ts";
import { cast, type Contact, groundFrame, springForce } from "../shared/rays.ts";
import { Hull } from "../shared/hull.ts";
import { Body } from "../shared/rigid.ts";
import { footprint, type Ground } from "../shared/terrain.ts";
import type { Params } from "../shared/params.ts";

export class Raycast implements Car3D {
  readonly body = Body.box(CAR.body, ...CAR.size);
  readonly hull = new Hull();
  readonly fan: boolean;
  private lengths = [CAR.rest, CAR.rest, CAR.rest, CAR.rest];
  private contacts: Contact[] = [];
  private loads = [0, 0, 0, 0];
  private sliding = [0, 0, 0, 0];
  private spins = [0, 0, 0, 0];
  private steerAngle = 0;

  constructor(fan: boolean) {
    this.fan = fan;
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
    this.hull.touching = 0;
    this.contacts = [0, 1, 2, 3].map((i) => cast(b, i, 0, this.fan, ground));
  }

  step(dt: number, c: Controls, ground: Ground): void {
    const b = this.body;
    this.steerAngle = c.steer * CAR.lock;
    // The springs.
    this.contacts = [0, 1, 2, 3].map((i) => cast(b, i, i < 2 ? this.steerAngle : 0, this.fan, ground));
    const up = b.axis([0, 1, 0]);
    this.contacts.forEach((ct, i) => {
      const rate = (ct.length - this.lengths[i]!) / dt;
      this.lengths[i] = ct.length;
      const f = ct.touching ? springForce(ct.length, rate) : 0;
      this.loads[i] = f > 0 ? f + CAR.wheel * G : 0;
      if (f > 0) b.push(scale(up, f), b.toWorld(MOUNTS[i]!));
    });
    // The air, and rolling resistance through the wheels on the ground.
    const grounded = this.contacts.filter((c) => c.touching).length / 4;
    b.push(scale(b.v, -0.42 * Math.hypot(...b.v) - (grounded * 0.012 * CAR.body * G) / Math.max(Math.hypot(...b.v), 1)));
    b.accelerate(dt);
    // Friction, as impulses kept in each wheel's circle.
    const speed = dot(b.v, b.axis([1, 0, 0]));
    const drive = (c.throttle * driveForce(speed)) / 2;
    const totals = this.contacts.map(() => [0, 0] as [number, number]);
    for (let pass = 0; pass < 4; pass++) {
      this.contacts.forEach((ct, i) => {
        if (!ct.touching || this.loads[i]! <= 0) return;
        const { forward, right } = groundFrame(ct);
        const v = b.velocityAt(ct.point);
        const most = CAR.grip * this.loads[i]! * dt;
        const t = totals[i]!;
        // Sideways: stop the sliding.
        const side = t[1] - dot(v, right) / b.inverseMassAt(ct.point, right);
        // Along: drive, brakes, or a locked rear wheel; else let it roll.
        const rear = i >= 2;
        const locked = rear && c.handbrake > 0;
        const brake = (c.brake * CAR.brakeTorque * (i < 2 ? CAR.brakeFront : 1 - CAR.brakeFront)) / 2 / CAR.radius;
        let fore = rear ? drive * dt : 0;
        if (brake > 0 || locked) {
          const stop = t[0] - dot(v, forward) / b.inverseMassAt(ct.point, forward);
          fore = locked ? stop : Math.max(-brake * dt, Math.min(brake * dt, stop));
        }
        // A locked wheel slides: its circle is all friction against its sliding.
        let [nf, ns] = [fore, locked ? side * 0.3 : side];
        const size = Math.hypot(nf, ns);
        this.sliding[i] = size > most ? Math.min(1.5, size / most) : 0;
        if (size > most) {
          nf *= most / size;
          ns *= most / size;
        }
        b.impulse(madd(scale(forward, nf - t[0]), right, ns - t[1]), ct.point);
        totals[i] = [nf, ns];
      });
    }
    // The body's own contacts with the ground, then the motion, then out of the ground.
    this.hull.collide(b, ground);
    b.move(dt);
    this.hull.separate(b, ground, dt);
    this.spins = this.spins.map((a, i) => a + ((i >= 2 && c.handbrake > 0 ? 0 : speed) / CAR.radius) * dt);
  }

  pose(): { x: V3; q: Quat } {
    return { x: this.body.x, q: this.body.q };
  }

  wheels(): WheelPose[] {
    return this.contacts.map((ct, i) => {
      const turn = axisAngle([0, 1, 0], -(i < 2 ? this.steerAngle : 0));
      return { x: ct.centre, q: qmul(this.body.q, qmul(turn, axisAngle([0, 0, 1], -this.spins[i]!))), contact: ct.touching, slip: this.sliding[i]! };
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
    const air = this.contacts.filter((c) => !c.touching).length;
    const slide = this.sliding.filter((s) => s > 0).length;
    const wheels = air === 4 ? (this.hull.touching > 0 ? "no wheel on the ground" : "in the air") : air > 0 ? `${air} wheel${air > 1 ? "s" : ""} off the ground` : "four on the ground";
    const lines = [`${this.fan ? "a fan of 9 rays" : "one ray"} a wheel; ${wheels}${slide > 0 ? `, ${slide} sliding` : ""}`, `loads ${this.loads.map((l) => (l / 1000).toFixed(1)).join(" / ")} kN`];
    const body = this.hull.describe(this.body);
    if (body !== null) lines.push(body);
    return lines;
  }
}

export function make(params: Params = {}): Raycast {
  return new Raycast(params.rays === "A fan of rays");
}


