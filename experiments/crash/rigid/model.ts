// The rigid car: the same nodes as the beam cars, held in one shape. It
// moves as one body (its centre of mass and its angle), stands on the same
// tyres, and meets the wall as rigid-body engines meet anything: when a
// node reaches the wall moving into it, one impulse reverses that point's
// speed, scaled by a coefficient of restitution e, all in one step. The
// energy the bounce does not return, ½ m v² (1 − e²) for a head-on hit, is
// simply gone, and the deceleration that did it lasted no time at all: as
// an impulse its peak is unbounded, and only the length of the step (or of
// the window a sensor averages over) gives it a number.

import { type Point, type Specs, Truss, WALL } from "../shared/truss.ts";
import type { Params } from "../shared/params.ts";

const NEVER = { spring: 1e9, damp: 0, deform: Number.POSITIVE_INFINITY, break: Number.POSITIVE_INFINITY };
const SPECS: Specs = { crumple: NEVER, cabin: NEVER, rear: NEVER };

export class RigidCar extends Truss {
  /** Mass (kg), moment of inertia about the centre of mass (kg m²). */
  readonly mass: number;
  readonly inertia: number;
  /** Each node's place relative to the centre of mass, the car level (m). */
  private body: Point[];
  /** Centre of mass, its velocity, the angle (rad, nose up +) and its rate. */
  centre: Point;
  velocity: Point = [0, 0];
  angle = 0;
  spin = 0;

  /** The coefficient of restitution: the share of its speed into the wall the car leaves with. */
  readonly restitution: number;

  constructor(restitution: number) {
    super(SPECS);
    this.restitution = restitution;
    this.note = "an impulse: only the 3 ms window gives it a size";
    this.mass = this.m.reduce((s, m) => s + m, 0);
    const cx = this.x.reduce((s, p, i) => s + this.m[i]! * p[0], 0) / this.mass;
    const cy = this.x.reduce((s, p, i) => s + this.m[i]! * p[1], 0) / this.mass;
    this.centre = [cx, cy];
    this.body = this.x.map((p) => [p[0] - cx, p[1] - cy]);
    this.inertia = this.body.reduce((s, r, i) => s + this.m[i]! * (r[0] * r[0] + r[1] * r[1]), 0);
  }

  /** Puts every node where the body's pose says, at the velocity its motion gives it. */
  private place(): void {
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    this.body.forEach((r, i) => {
      const rx = c * r[0] - s * r[1];
      const ry = s * r[0] + c * r[1];
      this.x[i] = [this.centre[0] + rx, this.centre[1] + ry];
      this.v[i] = [this.velocity[0] - this.spin * ry, this.velocity[1] + this.spin * rx];
    });
  }

  override launch(speed: number): this {
    this.place();
    super.launch(speed);
    this.velocity = [speed, 0];
    this.spin = 0;
    this.place();
    this.energy.kinetic = this.kinetic();
    return this;
  }

  override step(dt: number): void {
    // Gravity and the ground (the tyres, and any node scraping it), summed
    // into a force and a torque about the centre of mass.
    const f: Point[] = this.x.map((_, i) => [0, -this.m[i]! * 9.81]);
    const contact = this.ground(f, dt);
    let fx = 0;
    let fy = 0;
    let torque = 0;
    this.x.forEach((p, i) => {
      fx += f[i]![0];
      fy += f[i]![1];
      torque += (p[0] - this.centre[0]) * f[i]![1] - (p[1] - this.centre[1]) * f[i]![0];
    });
    this.velocity[0] += (fx / this.mass) * dt;
    this.velocity[1] += (fy / this.mass) * dt;
    this.spin += (torque / this.inertia) * dt;
    this.centre[0] += this.velocity[0] * dt;
    this.centre[1] += this.velocity[1] * dt;
    this.angle += this.spin * dt;
    this.energy.gravity += -this.mass * 9.81 * this.velocity[1] * dt;
    this.place();
    // The wall: the nodes past its face, as one contact at their centre.
    // If that point moves into the wall, one impulse along the wall's
    // normal sends it back at e times its speed; the car is then moved
    // back out of the wall.
    const inside = this.x.map((_, i) => i).filter((i) => this.x[i]![0] > WALL);
    if (inside.length > 0) {
      if (Number.isNaN(this.touched)) this.touched = this.time;
      const py = inside.reduce((s, i) => s + this.x[i]![1], 0) / inside.length;
      const ry = py - this.centre[1];
      const approach = this.velocity[0] - this.spin * ry;
      if (approach > 0) {
        const before = this.kinetic();
        const j = ((1 + this.restitution) * approach) / (1 / this.mass + (ry * ry) / this.inertia);
        this.velocity[0] -= j / this.mass;
        this.spin += (j * ry) / this.inertia;
        this.place();
        this.energy.impact += before - this.kinetic();
      }
      this.centre[0] -= Math.max(...inside.map((i) => this.x[i]![0])) - WALL;
      this.place();
    }
    this.energy.kinetic = this.kinetic();
    this.energy.elastic = 0;
    this.energy.contact = contact;
    this.time += dt;
  }
}

export function make(params: Params = {}): RigidCar {
  const e = typeof params.restitution === "number" ? params.restitution : 0.2;
  return new RigidCar(e).launch((typeof params.speed === "number" ? params.speed : 56) / 3.6);
}
