// A soft body on ray wheels: the body is the node-beam frame every
// Soft-Body Car shares, free to bend and break, but its wheels are the
// raycast vehicle's of Game Car Physics. Each corner looks down from the
// top of its strut (a belt-line node) along the body's own down for the
// ground under the wheel; a spring and damper push the strut node up by
// how far the wheel is pushed in, and the Magic Formula tyre (tyre.ts:
// combined slip, load sensitivity, the relaxation lag) pushes the hub's
// floor node along the ground. Each wheel spins with its own inertia under
// the drive, the brakes and the tyre's torque back on it.
//
// Until the body hits something it drives as the rigid raycast car does;
// the rays see only the ground's surface, so a kerb's edge is climbed in a
// step and a wall or pole is met by the body alone.

import { AXLES, COLUMNS, crossV, dotV, frameOf, unit } from "../shared/body.ts";
import { layout, MASS, SoftCar, type WheelDraw } from "../shared/car.ts";
import type { Controls } from "../shared/controls.ts";
import { RUNS, surface } from "../shared/course.ts";
import { G, type V3 } from "../shared/nodebeam.ts";
import type { Params } from "../shared/params.ts";
import { peakSlip, surface as road, TYRE, TyreSlip } from "../shared/tyre.ts";

const DRY = road("Dry");
/** The wheel: radius and width (m), its mass (kg, carried on the hub's floor node), its inertia with its share of the drivetrain (kg m²). */
const WHEEL = { radius: 0.31, width: 0.2, mass: 35, inertia: TYRE.inertia + 0.3 };
/** The strut: rate (N/m), damping (N s/m), its length at the built height (m), the travel before the bump stop (m) and its rate (N/m). */
const STRUT = { spring: 32000, damp: 2400, built: 0.55, travel: 0.18, bump: 200000 };
/** Steering lock (rad). */
const LOCK = 0.3;

/** A wheel's spin after dt under a torque, with a brake that never turns it backwards. */
function spin(omega: number, torque: number, brake: number, dt: number): number {
  const free = omega + (dt * torque) / WHEEL.inertia;
  const grip = (dt * brake) / WHEEL.inertia;
  if (Math.abs(free) <= grip) return 0;
  return free - Math.sign(free) * grip;
}

export class RayCar extends SoftCar {
  private readonly struts: number[] = [];
  private readonly hubs: number[] = [];
  private readonly tyres = [0, 1, 2, 3].map(() => new TyreSlip());
  private rests = [0, 0, 0, 0];
  private lengths = [STRUT.built, STRUT.built, STRUT.built, STRUT.built];
  private omega = [0, 0, 0, 0];
  private angles = [0, 0, 0, 0];
  private loads = [0, 0, 0, 0];
  private slips = [0, 0, 0, 0];
  private steerAngle = 0;

  constructor(start: V3, drive: ReturnType<typeof layout>) {
    super(start, MASS - 4 * WHEEL.mass, drive);
    for (const [xw, side] of [
      [AXLES.front, 0],
      [AXLES.front, 1],
      [AXLES.rear, 0],
      [AXLES.rear, 1],
    ] as const) {
      const col = COLUMNS.indexOf(xw);
      this.struts.push(this.body.belt[col]![side]);
      const hub = this.body.floor[col]![side];
      this.hubs.push(hub);
    }
    // The wheels' mass rides on the hubs' floor nodes.
    for (const hub of this.hubs) this.nb.setMass(hub, this.nb.massOf(hub) + WHEEL.mass);
  }

  /** Preloads each strut to carry its corner's share of the weight (wheels and all: they ride on the hub nodes) at the built height. */
  protected override tune(): void {
    const nb = this.nb;
    let m = 0;
    let mx = 0;
    for (let i = 0; i < nb.nodes; i++) {
      m += nb.m[i]!;
      mx += nb.m[i]! * (nb.x[3 * i]! - this.start[0]);
    }
    const x = mx / m;
    const span = AXLES.front - AXLES.rear;
    this.rests = [0, 1, 2, 3].map((i) => {
      const axle = i < 2 ? (x - AXLES.rear) / span : (AXLES.front - x) / span;
      return STRUT.built + (m * G * axle) / 2 / STRUT.spring;
    });
  }

  protected spinUp(speed: number): void {
    this.omega = [0, 1, 2, 3].map(() => speed / WHEEL.radius);
    for (const t of this.tyres) t.reset();
  }

  protected wheelSpins(): number[] {
    return this.omega;
  }

  protected corners(dt: number, c: Controls, shaftTorque: number): void {
    const nb = this.nb;
    const frame = frameOf(nb, this.body);
    const up = frame.up;
    this.steerAngle = c.steer * LOCK;
    for (let i = 0; i < 4; i++) {
      const strut = this.struts[i]!;
      const hub = this.hubs[i]!;
      const p: V3 = [nb.x[3 * strut]!, nb.x[3 * strut + 1]!, nb.x[3 * strut + 2]!];
      // The ray: down the body's own axis to where the wheel would touch the
      // surface under it. A surface above the strut's top (the wall, once
      // the front has crumpled into it) is not under it: the ray starts
      // inside the solid and finds nothing.
      const ground = surface(p[0], p[2]);
      const above = ground.height > p[1] - 0.05;
      const reach = above ? Number.POSITIVE_INFINITY : (p[1] - ground.height - WHEEL.radius) / Math.max(0.3, up[1]);
      const length = Math.min(reach, this.rests[i]!);
      const rate = (length - this.lengths[i]!) / dt;
      this.lengths[i] = length;
      let load = 0;
      if (reach < this.rests[i]!) {
        // At most a little past the bump stop: a ray that finds the ground
        // far above the wheel (a step up) climbs it hard, not explosively.
        const squeeze = Math.min(this.rests[i]! - reach, this.rests[i]! - STRUT.built + STRUT.travel + 0.05);
        load = Math.max(0, STRUT.spring * squeeze - STRUT.damp * rate + Math.max(0, squeeze - (this.rests[i]! - STRUT.built) - STRUT.travel) * STRUT.bump);
        nb.push(strut, load * up[0], load * up[1], load * up[2]);
      }
      // The wheel's own mass rides on the hub node, so the strut carries it: the tyre's load is the strut's force.
      this.loads[i] = load;
      // The tyre, in the ground's plane: the wheel's heading (the front ones steered) and its right.
      const n = ground.n;
      const heading = i < 2 ? rotate(frame.forward, up, -this.steerAngle) : frame.forward;
      const along = unit([heading[0] - n[0] * dotV(heading, n), heading[1] - n[1] * dotV(heading, n), heading[2] - n[2] * dotV(heading, n)]);
      const right = crossV(along, n);
      const v: V3 = [nb.v[3 * hub]!, nb.v[3 * hub + 1]!, nb.v[3 * hub + 2]!];
      let fx = 0;
      if (this.loads[i]! > 0) {
        const [tx, ty] = this.tyres[i]!.update(dt, dotV(v, along), -dotV(v, right), this.omega[i]! * WHEEL.radius, DRY, this.loads[i]!);
        fx = tx;
        nb.push(hub, tx * along[0] - ty * right[0], tx * along[1] - ty * right[1], tx * along[2] - ty * right[2]);
        this.slips[i] = Math.hypot(this.tyres[i]!.sx, this.tyres[i]!.sy) / peakSlip(DRY);
      } else {
        this.tyres[i]!.reset();
        this.slips[i] = 0;
      }
      const drive = this.shares[i]! * shaftTorque;
      this.drives[i] = drive;
      this.omega[i] = spin(this.omega[i]!, drive - fx * WHEEL.radius, this.brakeOn(i, c), dt);
      this.angles[i] = this.angles[i]! + this.omega[i]! * dt;
    }
  }

  wheels(): WheelDraw[] {
    const nb = this.nb;
    const frame = frameOf(nb, this.body);
    return this.struts.map((strut, i) => {
      const p: V3 = [nb.x[3 * strut]!, nb.x[3 * strut + 1]!, nb.x[3 * strut + 2]!];
      const side = i % 2 === 0 ? -1 : 1;
      const centre: V3 = [0, 1, 2].map((d) => p[d]! - frame.up[d]! * this.lengths[i]! + frame.right[d]! * side * 0.08) as V3;
      const heading = i < 2 ? rotate(frame.forward, frame.up, -this.steerAngle) : frame.forward;
      return { kind: "ray", centre, axle: crossV(heading, frame.up), up: frame.up, angle: this.angles[i]!, radius: WHEEL.radius, width: WHEEL.width };
    });
  }

  grounded(): number {
    return this.loads.filter((l) => l > 0).length;
  }

  info(): string[] {
    const nb = this.nb;
    return [`Ray wheels: ${nb.nodes} nodes, ${nb.beams} beams`, `${this.box.gear()}, ${Math.round(this.box.engine.omega * 9.549)} rpm`, `wheel loads ${this.loads.map((l) => (l / 1000).toFixed(1)).join(" / ")} kN`];
  }
}

/** v turned about the unit axis a by angle θ (Rodrigues). */
function rotate(v: V3, a: V3, theta: number): V3 {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const k = crossV(a, v);
  const d = dotV(a, v) * (1 - c);
  return [v[0] * c + k[0] * s + a[0] * d, v[1] * c + k[1] * s + a[1] * d, v[2] * c + k[2] * s + a[2] * d];
}

export function make(params: Params = {}): SoftCar {
  const run = RUNS[String(params.run)] ?? RUNS["Kerb, ramp and wall"]!;
  const car = new RayCar(run.start, layout(params.drive));
  car.finish(run.speed);
  return car;
}
