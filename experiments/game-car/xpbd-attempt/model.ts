// Rigid-body wheels on joints, solved with extended position-based dynamics
// (XPBD, as in Müller, Macklin, Chentanez, Jeschke and Kim, "Detailed Rigid
// Body Simulation with Extended Position Based Dynamics", 2020).
//
// Five bodies: the chassis and four wheels, each wheel a 40 kg cylinder
// with its own mass and spin. Each wheel is held to the chassis by:
//
//   a sliding joint  its centre stays on the line down the suspension's
//                    axis from its mount (a position constraint across
//                    that line); along it, the spring and damper push
//   a hinge          its axle stays parallel to the chassis's (an angle
//                    constraint), turned by the steering at the front
//
// and touches the ground itself: the deepest point of its rim (sampled
// round its lower half, so a kerb's edge meets the front of the tyre first)
// is pushed out along the line to the wheel's centre, and friction holds it
// (static friction in the position pass, as far as μ times the normal
// push allows; dynamic friction in the velocity pass). The engine's torque
// turns the rear wheels and, back, the chassis; the brakes resist each
// wheel's spin against the chassis.
//
// Each step of the loop is split into substeps; each substep predicts every
// body's motion under its forces, corrects the positions to meet the joints
// and contacts (each constraint once, its correction shared by the two
// bodies' generalized inverse masses), derives the velocities from how far
// the bodies moved, and applies dynamic friction.

import { CAR, type Car3D, type Controls, driveForce, G, MOUNTS, RIDE, SAG, type WheelPose } from "../shared/car.ts";
import { add, axisAngle, conj, cross, dot, headingUp, length, madd, normalize, qmul, qnormalize, type Quat, rotate, scale, spinBy, sub, unrotate, type V3 } from "../shared/math.ts";
import type { Params } from "../shared/params.ts";
import { Body } from "../shared/rigid.ts";
import type { Ground } from "../shared/terrain.ts";

const SUBSTEPS = 4;
/**
 * Passes over the joints and contacts each substep. A wheel's friction is
 * measured against the wheel alone, but the joints keep dragging it with
 * the chassis behind it: one pass let through nearly twice the grip (the
 * car cornered at 1.9 g and rolled over). Several passes, the friction's
 * pushes added up against μ times the normal's, keep it within the limit.
 */
const ITERATIONS = 4;
const STATIC = 1.0;
/**
 * A rim this close to the ground (m) counts as touching it: rolling down a
 * slope that falls away, a wheel rides a millimetre or two above it each
 * substep (gravity has had too little time to close the gap), and without
 * a margin it would get no friction and steer on air.
 */
const MARGIN = 0.005;
const DYNAMIC = 0.9;
/** The rim's sample angles from straight down, in the wheel's plane (rad). */
const RIM = Array.from({ length: 17 }, (_, k) => ((-80 + 10 * k) * Math.PI) / 180);

/** Turns a body by a small rotation vector (rad, world axes). */
function turn(b: Body, by: V3): void {
  const dq = qmul([0, by[0], by[1], by[2]], b.q);
  b.q = qnormalize([b.q[0] + 0.5 * dq[0], b.q[1] + 0.5 * dq[1], b.q[2] + 0.5 * dq[2], b.q[3] + 0.5 * dq[3]]);
}

/** The generalized inverse mass of a body for a push along n at world point p. */
function inverseMass(b: Body, p: V3, n: V3): number {
  return b.inverseMassAt(p, n);
}

/**
 * Moves two bodies (b2 may be null: the ground) so that point p1 on b1
 * moves by +c n and point p2 on b2 by −c n between them (a correction of
 * size c along n, zero compliance), shared by their inverse masses.
 * Returns the push (the Lagrange multiplier's change, N s²).
 */
function correct(b1: Body, p1: V3, b2: Body | null, p2: V3, n: V3, c: number): number {
  const w1 = inverseMass(b1, p1, n);
  const w2 = b2 ? inverseMass(b2, p2, n) : 0;
  const lambda = c / (w1 + w2);
  const P = scale(n, lambda);
  b1.x = madd(b1.x, P, 1 / b1.mass);
  turn(b1, b1.invInertia(cross(sub(p1, b1.x), P)));
  if (b2) {
    b2.x = madd(b2.x, P, -1 / b2.mass);
    turn(b2, scale(b2.invInertia(cross(sub(p2, b2.x), P)), -1));
  }
  return lambda;
}

/** Turns b1 by +θ about n and b2 by −θ, shared by their angular inverse masses (an angle correction of size θ). */
function align(b1: Body, b2: Body, n: V3, theta: number): void {
  const w1 = dot(n, b1.invInertia(n));
  const w2 = dot(n, b2.invInertia(n));
  const lambda = theta / (w1 + w2);
  const P = scale(n, lambda);
  turn(b1, b1.invInertia(P));
  turn(b2, scale(b2.invInertia(P), -1));
}

/**
 * A friction push P (N s², or N s in the velocity pass) at wheel w's contact
 * point p: it moves the chassis and the wheel together (the joint holds the
 * wheel to the chassis across the road: the wheel's mass is lumped into
 * the chassis's), and its part along the road also spins the wheel.
 * `velocity`: change velocities (an impulse) instead of positions.
 */
function frictionPush(c: Body, w: Body, p: V3, P: V3, velocity: boolean): void {
  const mass = c.mass + w.mass;
  const dx = scale(P, 1 / mass);
  const dth = c.invInertia(cross(sub(p, c.x), P));
  const axle = w.axis([0, 0, 1]);
  const spin = scale(axle, dot(cross(sub(p, w.x), P), axle) / w.inertia[2]);
  if (velocity) {
    c.v = add(c.v, dx);
    c.w = add(c.w, dth);
    w.v = add(w.v, add(dx, cross(dth, sub(w.x, c.x))));
    w.w = add(w.w, add(dth, spin));
  } else {
    c.x = add(c.x, dx);
    turn(c, dth);
    w.x = add(w.x, add(dx, cross(dth, sub(w.x, c.x))));
    turn(w, add(dth, spin));
  }
}

/** The inverse mass of the chassis-and-wheel at contact point p along t (spinning the wheel too when t runs along the road). */
function frictionMass(c: Body, w: Body, p: V3, t: V3): number {
  const rc = cross(sub(p, c.x), t);
  const k = c.invInertia(rc);
  const axle = w.axis([0, 0, 1]);
  const lever = dot(cross(sub(p, w.x), t), axle);
  return 1 / (c.mass + w.mass) + dot(rc, k) + (lever * lever) / w.inertia[2];
}

export class XpbdWheels implements Car3D {
  readonly chassis = Body.box(CAR.body, ...CAR.size);
  /** A wheel: a cylinder, its axle along its z. */
  readonly wheel = [0, 1, 2, 3].map(() => new Body(CAR.wheel, [(CAR.wheel * (3 * CAR.radius ** 2 + CAR.width ** 2)) / 12, (CAR.wheel * (3 * CAR.radius ** 2 + CAR.width ** 2)) / 12, (CAR.wheel * CAR.radius ** 2) / 2]));
  private steerAngle = 0;
  private touching = [false, false, false, false];
  private sliding = [0, 0, 0, 0];
  /** The joints' largest errors in the last step: across the sliding joint (m) and in the hinge (rad). */
  jointError = 0;
  hingeError = 0;

  reset(x: number, z: number, heading: number, speed: number, ground: Ground): void {
    const c = this.chassis;
    // Tilted to the ground, at its ride height along the ground's normal.
    const n = ground.normal(x, z);
    c.q = headingUp(heading, n);
    c.x = madd([x, ground.height(x, z), z], n, RIDE + 0.02);
    c.v = scale(c.axis([1, 0, 0]), speed);
    c.w = [0, 0, 0];
    this.wheel.forEach((w, i) => {
      w.q = c.q;
      w.x = c.toWorld(add(MOUNTS[i]!, [0, -(CAR.rest - SAG), 0]));
      w.v = c.v;
      w.w = scale(c.axis([0, 0, 1]), -speed / CAR.radius);
    });
  }

  /** Wheel i's axle as the chassis holds it: its z axis, steered at the front. */
  private axle(i: number): V3 {
    const steer = i < 2 ? this.steerAngle : 0;
    return this.chassis.axis(rotate(axisAngle([0, 1, 0], -steer), [0, 0, 1]));
  }

  /** The deepest point of wheel i's rim below the ground, or within the margin above it: [point, depth (m, + below), normal]. */
  private contact(i: number, ground: Ground): [V3, number, V3] | null {
    const w = this.wheel[i]!;
    const a = w.axis([0, 0, 1]);
    // The wheel's plane: "down" as far as the axle allows, and forward.
    let down = sub([0, -1, 0], scale(a, dot([0, -1, 0], a)));
    if (length(down) < 1e-6) return null;
    down = normalize(down);
    const fwd = cross(down, a);
    let best: [V3, number] | null = null;
    for (const t of RIM) {
      const p = add(w.x, add(scale(down, CAR.radius * Math.cos(t)), scale(fwd, CAR.radius * Math.sin(t))));
      const depth = ground.height(p[0], p[2]) - p[1];
      if (depth > -MARGIN && (best === null || depth > best[1])) best = [p, depth];
    }
    if (!best) return null;
    const n = normalize(sub(w.x, best[0]));
    // How far along n the point must move to leave the ground (the vertical depth seen along n).
    return [best[0], best[1] * Math.max(n[1], 0.2), n];
  }

  step(dt: number, ctl: Controls, ground: Ground): void {
    this.steerAngle = ctl.steer * CAR.lock;
    const h = dt / SUBSTEPS;
    const bodies = [this.chassis, ...this.wheel];
    this.jointError = 0;
    this.hingeError = 0;
    for (let sub_ = 0; sub_ < SUBSTEPS; sub_++) {
      const c = this.chassis;
      const down = c.axis([0, -1, 0]);
      // Forces: the suspension's springs and dampers between chassis and wheels,
      // the drive and brakes as torques between them, the air on the chassis.
      const forward = c.axis([1, 0, 0]);
      const speed = dot(c.v, forward);
      const drive = (ctl.throttle * driveForce(speed) * CAR.radius) / 2;
      // Each wheel's load on the ground (N): what its spring pushes down and its weight.
      const support = [0, 0, 0, 0];
      this.wheel.forEach((w, i) => {
        const mount = c.toWorld(MOUNTS[i]!);
        const l = dot(sub(w.x, mount), down);
        const rate = dot(sub(w.v, c.velocityAt(mount)), down);
        let f = CAR.spring * (CAR.rest - l) - CAR.damper * rate;
        if (l < CAR.rest - CAR.travel) f += 20 * CAR.spring * (CAR.rest - CAR.travel - l);
        if (l > CAR.rest + CAR.travel) f -= 20 * CAR.spring * (l - CAR.rest - CAR.travel);
        c.push(scale(down, -f), mount);
        w.push(scale(down, f));
        support[i] = Math.max(0, f) + CAR.wheel * G;
        const axle = this.axle(i);
        // Drive (rear): turning the wheel forwards is turning it about −axle.
        if (i >= 2 && drive > 0) {
          w.twist(scale(axle, -drive));
          c.twist(scale(axle, drive));
        }
        // Brakes: resisting the wheel's spin against the chassis, at most their torque.
        const brake = (ctl.brake * CAR.brakeTorque * (i < 2 ? CAR.brakeFront : 1 - CAR.brakeFront)) / 2 + (i >= 2 ? ctl.handbrake * 2500 : 0);
        if (brake > 0) {
          const rel = dot(sub(w.w, c.w), axle);
          const stop = (Math.abs(rel) * w.inertia[2]) / h;
          const t = -Math.sign(rel) * Math.min(brake, stop);
          w.twist(scale(axle, t));
          c.twist(scale(axle, -t));
        }
      });
      c.push(scale(c.v, -0.42 * length(c.v)));
      // Predict.
      const before = bodies.map((b) => ({ x: b.x, q: b.q }));
      for (const b of bodies) {
        b.accelerate(h, G);
        b.x = madd(b.x, b.v, h);
        b.q = spinBy(b.q, b.w, h);
      }
      // Correct: joints, then contacts, a few passes, the contacts' pushes added up.
      const normals: number[] = [0, 0, 0, 0];
      const frictions: number[] = [0, 0, 0, 0];
      const points: (V3 | null)[] = [null, null, null, null];

      for (let pass = 0; pass < ITERATIONS; pass++) this.wheel.forEach((w, i) => {
        // Sliding joint: the wheel's centre back onto the suspension's line.
        const mount = c.toWorld(MOUNTS[i]!);
        const axis = c.axis([0, -1, 0]);
        const rel = sub(w.x, mount);
        const onLine = madd(mount, axis, dot(rel, axis));
        const off = sub(w.x, onLine);
        const e = length(off);
        if (e > 1e-9) correct(c, onLine, w, w.x, scale(off, 1 / e), e);
        this.jointError = Math.max(this.jointError, e);
        // Hinge: the wheel's axle onto the chassis's.
        const aw = w.axis([0, 0, 1]);
        const ac = this.axle(i);
        const x = cross(aw, ac);
        const s = length(x);
        if (s > 1e-9) align(w, c, scale(x, 1 / s), Math.asin(Math.min(1, s)));
        this.hingeError = Math.max(this.hingeError, Math.asin(Math.min(1, s)));
        // Contact: the rim out of the ground, and static friction.
        const hit = this.contact(i, ground);
        if (pass === 0) this.touching[i] = false;
        if (!hit) return;
        this.touching[i] = true;
        const [p, depth, n] = hit;
        if (depth > 0) normals[i] = normals[i]! + correct(w, p, null, p, n, depth);
        points[i] = p;
        // How far that rim point has moved over the ground this substep.
        const local = unrotate(w.q, sub(p, w.x));
        const was = add(before[i + 1]!.x, rotate(before[i + 1]!.q, local));
        const moved = sub(p, was);
        const tangent = sub(moved, scale(n, dot(moved, n)));
        const slip = length(tangent);
        if (slip > 1e-9) {
          // Static friction, against the chassis-and-wheel, as far as μ
          // times the wheel's load allows (the normal pushes, added over the
          // passes, count the same support again each time the joint
          // presses the light wheel back into the ground).
          const t = scale(tangent, 1 / slip);
          const wt = frictionMass(c, w, p, t);
          const room = STATIC * support[i]! * h * h - frictions[i]!;
          const push = Math.min(slip / wt, Math.max(0, room));
          if (push > 0) frictionPush(c, w, p, scale(t, -push), false);
          frictions[i] = frictions[i]! + push;
        }
      });
      // Velocities from the motion.
      bodies.forEach((b, k) => {
        b.v = scale(sub(b.x, before[k]!.x), 1 / h);
        let dq = qmul(b.q, conj(before[k]!.q));
        if (dq[0] < 0) dq = [-dq[0], -dq[1], -dq[2], -dq[3]];
        b.w = [(2 * dq[1]) / h, (2 * dq[2]) / h, (2 * dq[3]) / h];
      });
      // Dynamic friction and no bounce at the contacts.
      this.wheel.forEach((w, i) => {
        const p = points[i];
        if (!p) {
          this.sliding[i] = 0;
          return;
        }
        const hit = this.contact(i, ground);
        const n = hit ? hit[2] : normalize(sub(w.x, p));
        const v = w.velocityAt(p);
        const vn = dot(v, n);
        const vt = sub(v, scale(n, vn));
        const st = length(vt);
        const fn = support[i]!;
        this.sliding[i] = st > 0.3 ? Math.min(1.5, st / 3) : 0;
        if (st > 1e-9) {
          // Dynamic friction: the impulse that would stop the sliding, at most μ times the normal force times the substep.
          const t = scale(vt, 1 / st);
          // What the static pass already spent this substep comes off the budget.
          const J = Math.min(st / frictionMass(c, w, p, t), Math.max(0, h * DYNAMIC * fn - frictions[i]! / h));
          frictionPush(c, w, p, scale(t, -J), true);
        }
        if (vn < 0) w.impulse(scale(n, -vn / inverseMass(w, p, n)), p);
      });
    }
  }

  pose(): { x: V3; q: Quat } {
    return { x: this.chassis.x, q: this.chassis.q };
  }

  wheels(): WheelPose[] {
    return this.wheel.map((w, i) => ({ x: w.x, q: w.q, contact: this.touching[i]!, slip: this.sliding[i]! }));
  }

  speed(): number {
    return dot(this.chassis.v, this.chassis.axis([1, 0, 0]));
  }

  heading(): number {
    const f = this.chassis.axis([1, 0, 0]);
    return Math.atan2(-f[2], f[0]);
  }

  /** Kinetic and potential energy of all five bodies and the springs (J). */
  energy(): number {
    const c = this.chassis;
    let e = 0;
    for (const b of [c, ...this.wheel]) e += b.energy() + b.mass * G * b.x[1];
    const down = c.axis([0, -1, 0]);
    this.wheel.forEach((w, i) => {
      const l = dot(sub(w.x, c.toWorld(MOUNTS[i]!)), down);
      e += 0.5 * CAR.spring * (CAR.rest - l) ** 2;
    });
    return e;
  }

  info(): string[] {
    const air = this.touching.filter((t) => !t).length;
    return [`5 bodies, ${SUBSTEPS} substeps a step; ${air === 4 ? "in the air" : air > 0 ? `${air} wheel${air > 1 ? "s" : ""} off the ground` : "four on the ground"}`, `joint errors: ${(this.jointError * 1000).toFixed(2)} mm, ${((this.hingeError * 180) / Math.PI).toFixed(2)}°`];
  }
}

export function make(_params: Params = {}): XpbdWheels {
  return new XpbdWheels();
}
