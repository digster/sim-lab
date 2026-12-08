// A rigid body: position, orientation, linear and angular velocity, its
// mass and its inertia (a diagonal tensor in its own axes: a box's).
//
// Free rotation is integrated in the body's own axes, where the inertia is
// constant, with Euler's equations I ω̇ = τ − ω × I ω and a fourth-order
// Runge-Kutta step, then the orientation turned by the step's mean angular
// velocity. The ω × I ω term is what makes a tumbling box wobble (and a
// thrown phone flip about its middle axis); integrating it explicitly in
// the world, as many game engines do, slowly adds energy.

import { add, cross, madd, qmul, type Quat, qnormalize, rotate, scale, spinBy, sub, unrotate, type V3 } from "./math.ts";

export class Body {
  mass: number;
  /** Principal moments of inertia (kg m²) about the body's x, y, z axes. */
  inertia: V3;
  x: V3 = [0, 0, 0];
  q: Quat = [1, 0, 0, 0];
  v: V3 = [0, 0, 0];
  /** Angular velocity, in the world's axes. */
  w: V3 = [0, 0, 0];
  private force: V3 = [0, 0, 0];
  private torque: V3 = [0, 0, 0];

  constructor(mass: number, inertia: V3) {
    this.mass = mass;
    this.inertia = inertia;
  }

  /** A box's body: mass and side lengths (m) along x, y, z. */
  static box(mass: number, sx: number, sy: number, sz: number): Body {
    return new Body(mass, [(mass * (sy * sy + sz * sz)) / 12, (mass * (sx * sx + sz * sz)) / 12, (mass * (sx * sx + sy * sy)) / 12]);
  }

  /** A point in the body's own axes, in the world's. */
  toWorld(p: V3): V3 {
    return add(this.x, rotate(this.q, p));
  }

  /** A direction in the body's own axes, in the world's. */
  axis(d: V3): V3 {
    return rotate(this.q, d);
  }

  /** The velocity of a world point fixed to the body. */
  velocityAt(p: V3): V3 {
    return add(this.v, cross(this.w, sub(p, this.x)));
  }

  /** The inverse inertia applied to a world vector. */
  invInertia(v: V3): V3 {
    const l = unrotate(this.q, v);
    return rotate(this.q, [l[0] / this.inertia[0], l[1] / this.inertia[1], l[2] / this.inertia[2]]);
  }

  /** How hard it is to change the velocity of point p along n (the inverse of the effective mass). */
  inverseMassAt(p: V3, n: V3): number {
    const rn = cross(sub(p, this.x), n);
    const k = this.invInertia(rn);
    return 1 / this.mass + rn[0] * k[0] + rn[1] * k[1] + rn[2] * k[2];
  }

  /** An impulse J (N s) at a world point. */
  impulse(J: V3, at: V3): void {
    this.v = madd(this.v, J, 1 / this.mass);
    this.w = add(this.w, this.invInertia(cross(sub(at, this.x), J)));
  }

  /**
   * Moves and turns the body as an impulse P (N s) at a world point would
   * change its velocities over one second, without changing them: a
   * position correction (pushing it out of the ground) that adds no energy.
   */
  shift(P: V3, at: V3): void {
    const turn = this.invInertia(cross(sub(at, this.x), P));
    this.x = madd(this.x, P, 1 / this.mass);
    this.q = spinBy(this.q, turn, 1);
  }

  /** A force (N) at a world point, for the next step. */
  push(F: V3, at: V3 = this.x): void {
    this.force = add(this.force, F);
    this.torque = add(this.torque, cross(sub(at, this.x), F));
  }

  /** A torque (N m), for the next step. */
  twist(T: V3): void {
    this.torque = add(this.torque, T);
  }

  /** Kinetic energy (J). */
  energy(): number {
    const l = unrotate(this.q, this.w);
    return 0.5 * this.mass * (this.v[0] ** 2 + this.v[1] ** 2 + this.v[2] ** 2) + 0.5 * (this.inertia[0] * l[0] ** 2 + this.inertia[1] * l[1] ** 2 + this.inertia[2] * l[2] ** 2);
  }

  /** Angular momentum about the centre of mass, in the world's axes. */
  angularMomentum(): V3 {
    const l = unrotate(this.q, this.w);
    return rotate(this.q, [this.inertia[0] * l[0], this.inertia[1] * l[1], this.inertia[2] * l[2]]);
  }

  /**
   * Advances the angular velocity by Euler's equations over dt (RK4 in the
   * body's axes) under a world torque, without turning the body.
   */
  spin(dt: number, torque: V3 = [0, 0, 0]): void {
    const I = this.inertia;
    const t = unrotate(this.q, torque);
    const f = (w: V3): V3 => {
      const L: V3 = [I[0] * w[0], I[1] * w[1], I[2] * w[2]];
      const g = cross(w, L);
      return [(t[0] - g[0]) / I[0], (t[1] - g[1]) / I[1], (t[2] - g[2]) / I[2]];
    };
    const w0 = unrotate(this.q, this.w);
    const k1 = f(w0);
    const k2 = f(madd(w0, k1, dt / 2));
    const k3 = f(madd(w0, k2, dt / 2));
    const k4 = f(madd(w0, k3, dt));
    const w1 = add(w0, scale(add(add(k1, scale(k2, 2)), add(scale(k3, 2), k4)), dt / 6));
    this.w = rotate(this.q, w1);
  }

  private before: V3 = [0, 0, 0];

  /** The forces, torques and gravity act on the velocities over dt (then impulses may change them). Clears the forces. */
  accelerate(dt: number, gravity = 9.81): void {
    this.v = madd(this.v, add(this.force, [0, -gravity * this.mass, 0]), dt / this.mass);
    this.before = this.w;
    this.spin(dt, this.torque);
    this.force = [0, 0, 0];
    this.torque = [0, 0, 0];
  }

  /** The body moves over dt at its velocities (turning by the step's mean angular velocity). */
  move(dt: number): void {
    this.x = madd(this.x, this.v, dt);
    this.q = qnormalize(spinBy(this.q, scale(add(this.before, this.w), 0.5), dt));
    this.before = this.w;
  }

  /**
   * One free step: forces and gravity on the centre, then the orientation
   * and the spin together, by fourth-order Runge-Kutta in the body's axes
   * (q̇ = ½ q ω, I ω̇ = τ − ω × I ω): a box tumbling about its middle axis
   * flips over and back, and integrating the turn apart from the spin let
   * its energy drift 2% in 10 s.
   */
  step(dt: number, gravity = 9.81): void {
    this.v = madd(this.v, add(this.force, [0, -gravity * this.mass, 0]), dt / this.mass);
    this.x = madd(this.x, this.v, dt);
    const I = this.inertia;
    const tau = this.torque;
    type S = { q: Quat; w: V3 };
    const f = (s: S): S => {
      const t = unrotate(s.q, tau);
      const L: V3 = [I[0] * s.w[0], I[1] * s.w[1], I[2] * s.w[2]];
      const g = cross(s.w, L);
      const dq = qmul(s.q, [0, s.w[0], s.w[1], s.w[2]]);
      return { q: [0.5 * dq[0], 0.5 * dq[1], 0.5 * dq[2], 0.5 * dq[3]], w: [(t[0] - g[0]) / I[0], (t[1] - g[1]) / I[1], (t[2] - g[2]) / I[2]] };
    };
    const at = (s: S, k: S, h: number): S => ({ q: [s.q[0] + h * k.q[0], s.q[1] + h * k.q[1], s.q[2] + h * k.q[2], s.q[3] + h * k.q[3]], w: madd(s.w, k.w, h) });
    const s0: S = { q: this.q, w: unrotate(this.q, this.w) };
    const k1 = f(s0);
    const k2 = f(at(s0, k1, dt / 2));
    const k3 = f(at(s0, k2, dt / 2));
    const k4 = f(at(s0, k3, dt));
    const q = s0.q.map((v, i) => v + (dt / 6) * (k1.q[i]! + 2 * k2.q[i]! + 2 * k3.q[i]! + k4.q[i]!)) as Quat;
    const wb = s0.w.map((v, i) => v + (dt / 6) * (k1.w[i]! + 2 * k2.w[i]! + 2 * k3.w[i]! + k4.w[i]!)) as V3;
    this.q = qnormalize(q);
    this.w = rotate(this.q, wb);
    this.before = this.w;
    this.force = [0, 0, 0];
    this.torque = [0, 0, 0];
  }
}
