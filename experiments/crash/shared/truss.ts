// A car built from nodes and beams, seen from the side (2D), as BeamNG
// builds its cars in 3D (and Rigs of Rods before it): point masses joined
// by spring-dampers. Each beam has four numbers:
//
//   spring    its stiffness, as the force per unit of strain, EA (N)
//   damp      its damping, as a force per unit of strain rate, (N s)
//   deform    the force at which it bends for good: past it, the beam's
//             rest length moves so that the force stays at the limit
//             (plastic flow), and the work done is gone
//   break     the force at which it breaks: it is removed, and what it held
//             is gone
//
// The car is 4.4 m long and 1.4 m tall: a floor and a belt line from nose
// to tail, a roof over the cabin, posts and diagonal braces in every bay.
// Its front 1.25 m is the crumple zone (weaker beams), the cabin a stiff
// cage, the rear between. It drives nose first (along +x) into a rigid
// wall whose face is at WALL. A beam that has flowed past its stretch limit
// (half its length either way) breaks too: the deform force caps how hard
// a yielding beam can pull, so a break force above it would never be met.
//
// It stands on two wheels (the side view's two axles): floor nodes whose
// contact with the ground is a tyre's spring and damper 0.3 m below them,
// rolling freely; any other node that reaches the ground scrapes along it.
// Before the run it settles under its weight at rest, so it arrives at the
// wall level and still.
//
// Stepped explicitly (semi-implicit Euler) at a small step; every joule is
// accounted: kinetic, elastic (beams and the wall's contact), and
// dissipated (beam damping, plastic flow, broken beams' stored energy, the
// wall's damping, the ground's friction), so their sum stays the energy
// the car arrived with (plus gravity's work).

export type Point = [number, number];

export const G = 9.81;
/** Where the wall's face is (m). */
export const WALL = 6;

export interface BeamSpec {
  /** Stiffness EA (N), damping (N s), and the forces (N) at which it bends for good and breaks. */
  spring: number;
  damp: number;
  deform: number;
  break: number;
}

/** The wheels' tyres: radius (m), stiffness (N/m) and damping (N s/m), each standing for an axle's pair. */
export const TYRE = { radius: 0.3, k: 4e5, c: 1.2e4 };

/** How far a beam's rest length may flow from its first (a share of it) before it breaks. */
export const STRETCH = 0.5;

export interface Beam {
  a: number;
  b: number;
  rest: number;
  /** Its rest length when built (m). */
  first: number;
  spec: BeamSpec;
  broken: boolean;
  /** The last step's force (N, + tension) and length (m). */
  force: number;
  length: number;
  /** Which part of the car it belongs to. */
  zone: "crumple" | "cabin" | "rear";
}

export interface Energy {
  kinetic: number;
  /** What a rigid car's impact takes at once (J): zero for the beam cars. */
  impact: number;
  elastic: number;
  contact: number;
  damped: number;
  plastic: number;
  broken: number;
  friction: number;
  /** Gravity's work done on the car since the start (J). */
  gravity: number;
}

/** The beams' properties by zone, as a model chooses them. */
export type Specs = Record<Beam["zone"], BeamSpec>;

export class Truss {
  x: Point[] = [];
  v: Point[] = [];
  m: number[] = [];
  beams: Beam[] = [];
  /** Which nodes are the cabin's (for its deceleration). */
  cabin: number[] = [];
  energy: Energy = { kinetic: 0, impact: 0, elastic: 0, contact: 0, damped: 0, plastic: 0, broken: 0, friction: 0, gravity: 0 };
  /** The floor nodes the wheels are on (rear, front). */
  wheels: number[] = [];
  /** The cabin's floor nodes at its back and front: the car's own axis, for measuring the crush. */
  axis: [number, number] = [0, 0];
  /** The wall's contact: stiffness (N/m per node) and damping (N s/m per node). */
  wallK = 2e7;
  wallC = 2e4;
  /** Time since the start (s), and when the car first touched the wall (s; NaN until it has). */
  time = 0;
  touched = Number.NaN;
  /** A line the sketch shows under the peak deceleration, if the model has something to say about it. */
  note = "";

  /**
   * Builds the car at rest with its nose `gap` m short of the wall, its
   * 1400 kg spread over its nodes (a 200 kg engine at the front of the
   * cabin); `launch` settles it and sets it moving.
   */
  constructor(specs: Specs, gap = 0.3) {
    const columns = [0, 0.45, 0.9, 1.35, 1.8, 2.25, 2.7, 3.15, 3.5, 3.85, 4.15, 4.4];
    const floor = 0.3;
    const belt = 0.8;
    const roof = 1.4;
    const zone = (x: number): Beam["zone"] => (x >= 3.15 ? "crumple" : x >= 1.0 ? "cabin" : "rear");
    const nose = WALL - gap;
    const ox = nose - 4.4;
    const node = (x: number, y: number, mass: number): number => {
      this.x.push([ox + x, y]);
      this.v.push([0, 0]);
      this.m.push(mass);
      return this.x.length - 1;
    };
    const lower: number[] = [];
    const upper: number[] = [];
    const top: (number | null)[] = [];
    for (const c of columns) {
      lower.push(node(c, floor, 0));
      upper.push(node(c, belt + (c > 3.9 ? -0.15 : 0), 0));
      top.push(c >= 1.0 && c <= 2.7 ? node(c, roof, 0) : null);
    }
    const beam = (a: number, b: number, z: Beam["zone"]): void => {
      const pa = this.x[a]!;
      const pb = this.x[b]!;
      const rest = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
      this.beams.push({ a, b, rest, first: rest, spec: specs[z], broken: false, force: 0, length: rest, zone: z });
    };
    for (let i = 0; i < columns.length; i++) {
      const z = zone(columns[i]!);
      beam(lower[i]!, upper[i]!, z);
      if (top[i] != null) beam(upper[i]!, top[i]!, "cabin");
      if (i + 1 < columns.length) {
        const zn = zone((columns[i]! + columns[i + 1]!) / 2);
        beam(lower[i]!, lower[i + 1]!, zn);
        beam(upper[i]!, upper[i + 1]!, zn);
        beam(lower[i]!, upper[i + 1]!, zn);
        beam(upper[i]!, lower[i + 1]!, zn);
        if (top[i] != null && top[i + 1] != null) {
          beam(top[i]!, top[i + 1]!, "cabin");
          beam(upper[i]!, top[i + 1]!, "cabin");
          beam(top[i]!, upper[i + 1]!, "cabin");
        }
      }
    }
    // The windscreen and rear window: from the roof's ends down to the belt line.
    const first = top.findIndex((t) => t != null);
    const last = top.length - 1 - [...top].reverse().findIndex((t) => t != null);
    beam(top[first]!, upper[first - 1]!, "cabin");
    beam(top[last]!, upper[last + 1]!, "cabin");
    // Masses: 1200 kg spread evenly, and the engine's 200 kg on the floor at the cabin's front.
    const each = 1200 / this.x.length;
    this.m = this.m.map(() => each);
    const engine = lower[columns.indexOf(3.15)]!;
    this.m[engine] = this.m[engine]! + 100;
    this.m[upper[columns.indexOf(3.15)]!] = this.m[upper[columns.indexOf(3.15)]!]! + 100;
    this.cabin = this.x.map((_, i) => i).filter((i) => this.x[i]![0] - ox >= 1.0 && this.x[i]![0] - ox <= 2.7);
    this.wheels = [lower[columns.indexOf(0.9)]!, lower[columns.indexOf(3.5)]!];
    this.axis = [lower[columns.indexOf(1.0 + 0.35)]!, lower[columns.indexOf(2.7)]!];
  }

  /**
   * Lets the car settle on its wheels at rest (a second), then sets it
   * moving at `speed` (m/s) and starts the energy count afresh.
   */
  launch(speed: number): this {
    for (const v of this.v) v[0] = 0;
    for (let i = 0; i < 10000; i++) this.step(1e-4);
    for (const v of this.v) {
      v[0] = speed;
      v[1] = 0;
    }
    this.time = 0;
    this.touched = Number.NaN;
    const e = this.energy;
    e.impact = e.damped = e.plastic = e.broken = e.friction = e.gravity = 0;
    e.kinetic = this.kinetic();
    return this;
  }

  kinetic(): number {
    return this.v.reduce((s, v, i) => s + 0.5 * this.m[i]! * (v[0] * v[0] + v[1] * v[1]), 0);
  }

  /** The cabin's mean velocity (m/s). */
  cabinVelocity(): Point {
    let mx = 0;
    let my = 0;
    let m = 0;
    for (const i of this.cabin) {
      mx += this.m[i]! * this.v[i]![0];
      my += this.m[i]! * this.v[i]![1];
      m += this.m[i]!;
    }
    return [mx / m, my / m];
  }

  /** One explicit step of dt. */
  step(dt: number): void {
    const f: Point[] = this.x.map((_, i) => [0, -this.m[i]! * G]);
    let elastic = 0;
    for (const b of this.beams) {
      if (b.broken) continue;
      const pa = this.x[b.a]!;
      const pb = this.x[b.b]!;
      const dx = pb[0] - pa[0];
      const dy = pb[1] - pa[1];
      const L = Math.hypot(dx, dy) || 1e-9;
      const ux = dx / L;
      const uy = dy / L;
      const va = this.v[b.a]!;
      const vb = this.v[b.b]!;
      const rate = ((vb[0] - va[0]) * ux + (vb[1] - va[1]) * uy) / b.rest;
      let spring = (b.spec.spring * (L - b.rest)) / b.rest;
      // Plastic flow: past the deform force, the rest length moves to hold
      // the force at the limit, and the work is gone.
      if (Math.abs(spring) > b.spec.deform) {
        const limit = Math.sign(spring) * b.spec.deform;
        const before = b.rest;
        b.rest = L / (1 + limit / b.spec.spring);
        this.energy.plastic += Math.abs(limit * (b.rest - before));
        spring = limit;
      }
      const damp = b.spec.damp * rate;
      const force = spring + damp;
      b.force = force;
      b.length = L;
      if (Math.abs(force) > b.spec.break || Math.abs(b.rest / b.first - 1) > STRETCH) {
        // It breaks: what it stored is gone.
        b.broken = true;
        this.energy.broken += (0.5 * spring * spring * b.rest) / b.spec.spring;
        continue;
      }
      elastic += (0.5 * spring * spring * b.rest) / b.spec.spring;
      this.energy.damped += damp * rate * b.rest * dt;
      f[b.a]![0] += force * ux;
      f[b.a]![1] += force * uy;
      f[b.b]![0] -= force * ux;
      f[b.b]![1] -= force * uy;
    }
    // The wall: a stiff penalty spring and damper on any node past its face.
    let contact = 0;
    for (let i = 0; i < this.x.length; i++) {
      const depth = this.x[i]![0] - WALL;
      if (depth > 0) {
        if (Number.isNaN(this.touched)) this.touched = this.time;
        const vx = this.v[i]![0];
        const push = this.wallK * depth + Math.max(0, this.wallC * vx);
        f[i]![0] -= push;
        contact += 0.5 * this.wallK * depth * depth;
        this.energy.damped += Math.max(0, this.wallC * vx) * vx * dt;
      }
    }
    contact += this.ground(f, dt);
    this.integrate(f, dt);
    this.energy.elastic = elastic;
    this.energy.contact = contact;
  }

  /**
   * The ground's forces, added to f: the tyres' spring and damper under the
   * wheels (rolling, so no friction), a penalty spring under every other
   * node, with sliding friction (μ 0.3) along it. Returns what its springs
   * store (J) and counts what it dissipates.
   */
  protected ground(f: Point[], dt: number): number {
    let contact = 0;
    for (let i = 0; i < this.x.length; i++) {
      if (this.wheels.includes(i)) {
        const depth = TYRE.radius - this.x[i]![1];
        if (depth > 0) {
          const vy = this.v[i]![1];
          const up = Math.max(0, TYRE.k * depth - TYRE.c * vy);
          f[i]![1] += up;
          contact += 0.5 * TYRE.k * depth * depth;
          this.energy.damped += (up - TYRE.k * depth) * -vy * dt;
        }
        continue;
      }
      const depth = -this.x[i]![1];
      if (depth > 0) {
        const up = 1e6 * depth - Math.min(0, 2e3 * this.v[i]![1]);
        f[i]![1] += up;
        contact += 0.5 * 1e6 * depth * depth;
        if (this.v[i]![1] < 0) this.energy.damped += -2e3 * this.v[i]![1] * -this.v[i]![1] * dt;
        const vx = this.v[i]![0];
        const fr = Math.min(0.3 * Math.max(0, up), (Math.abs(vx) * this.m[i]!) / dt) * Math.sign(vx);
        f[i]![0] -= fr;
        this.energy.friction += fr * vx * dt;
      }
    }
    return contact;
  }

  /** Semi-implicit Euler (velocities, then positions), counting gravity's work. */
  protected integrate(f: Point[], dt: number): void {
    for (let i = 0; i < this.x.length; i++) {
      const v = this.v[i]!;
      v[0] += (f[i]![0] / this.m[i]!) * dt;
      v[1] += (f[i]![1] / this.m[i]!) * dt;
      this.x[i]![0] += v[0] * dt;
      this.x[i]![1] += v[1] * dt;
      this.energy.gravity += -this.m[i]! * G * v[1] * dt;
    }
    this.energy.kinetic = this.kinetic();
    this.time += dt;
  }

  /**
   * How far the nose has been pushed back towards the cabin (m): the
   * distance from the cabin's front to the foremost node, measured along
   * the cabin's floor (so tilting the car changes nothing), lost from the
   * 1.7 m it was built with.
   */
  crush(): number {
    const back = this.x[this.axis[0]]!;
    const front = this.x[this.axis[1]]!;
    const L = Math.hypot(front[0] - back[0], front[1] - back[1]);
    const u = [(front[0] - back[0]) / L, (front[1] - back[1]) / L];
    const ahead = Math.max(...this.x.map((p) => (p[0] - front[0]) * u[0]! + (p[1] - front[1]) * u[1]!));
    return Math.max(0, 1.7 - ahead);
  }

  /** Every joule: the energy now plus what has been dissipated, less gravity's work (J): constant, the energy it arrived with. */
  total(): number {
    const e = this.energy;
    return e.kinetic + e.impact + e.elastic + e.contact + e.damped + e.plastic + e.broken + e.friction - e.gravity;
  }
}
