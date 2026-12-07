// The beam suspension and node wheels the second and third Soft-Body Cars
// share: each corner is built from nodes and beams, as BeamNG builds one.
//
//   - a subframe of five body nodes per corner (four wishbone pivots and a
//     steering rack's end), braced to the floor and the belt line;
//   - an upright of five nodes braced together: the lower and upper ball
//     joints, the two hub nodes on the axle, and a steering arm behind it;
//   - wishbones: two beams from each ball joint to its pair of pivots, so
//     the upright swings up and down and turns about the line through the
//     ball joints (the kingpin);
//   - a tie rod from the rack to the steering arm: a HYDRO beam at the
//     front, whose length the steering changes, so the wheel turns; a fixed
//     toe link at the rear;
//   - a coilover from the lower ball joint up to the body: a spring beam
//     preloaded to carry the corner's weight, its damping in the beam, and a
//     SUPPORT beam beside it as the bump stop;
//   - the wheel itself (wheel.ts) round the hub nodes.
//
// The arms and rods bend for good past their deform forces, so after a hard
// hit a wheel can be left pointing somewhere else and the car pulls.

import { AXLES, type Body, COLUMNS } from "./body.ts";
import { type Layout, MASS, SoftCar, type WheelDraw } from "./car.ts";
import type { Controls } from "./controls.ts";
import { inside } from "./course.ts";
import { G, NodeBeam, HYDRO, SUPPORT, type BeamSpec, type V3 } from "./nodebeam.ts";
import { NodeWheel, type WheelSpec } from "./wheel.ts";

const FRAME: BeamSpec = { spring: 1e6, damp: 80, deform: 120000, strength: 300000 };
const UPRIGHT: BeamSpec = { spring: 1e6, damp: 60, deform: 80000, strength: 250000 };
const ARM: BeamSpec = { spring: 1e6, damp: 60, deform: 35000, strength: 90000 };
const TIE: BeamSpec = { spring: 1e6, damp: 60, deform: 20000, strength: 60000 };
/** The coilover: spring rate (N/m) and damping (N s/m); the bump stop's rate and the travel before it bites (m). */
export const COIL = { spring: 32000, damp: 2400, bump: 200000, gap: 0.09 };
/** How far the steering moves the tie rod, as a share of its length at full lock. */
const STEER = 0.1;

export interface Corner {
  wheel: NodeWheel;
  /** The upright's nodes (lower and upper ball joints, steering arm) and the subframe's pivots, for the torques' reactions. */
  upright: number[];
  pivots: number[];
  /** The arms, tie rod and coilover (beam indices). */
  arms: number[];
  tie: number;
  coil: number;
}

/** Builds the four corners (front left, front right, rear left, rear right) into nb, on the body. */
export function buildCorners(nb: NodeBeam, body: Body, place: (p: V3) => V3, spec: WheelSpec): Corner[] {
  const corners: Corner[] = [];
  for (const [xw, s] of [
    [AXLES.front, -1],
    [AXLES.front, 1],
    [AXLES.rear, -1],
    [AXLES.rear, 1],
  ] as const) {
    const col = COLUMNS.indexOf(xw);
    const side = s < 0 ? 0 : 1;
    const at = (x: number, y: number, z: number, m: number): number => nb.node(place([xw + x, y, s * z]), m, 0.6);
    // The subframe: wishbone pivots and the rack's end, braced to the body.
    const lf = at(0.22, 0.17, 0.36, 4);
    const lr = at(-0.22, 0.17, 0.36, 4);
    const uf = at(0.18, 0.52, 0.42, 4);
    const ur = at(-0.18, 0.52, 0.42, 4);
    const rack = at(-0.14, 0.3, 0.36, 4);
    const pivots = [lf, lr, uf, ur, rack];
    const anchors = [body.floor[col]![side], body.floor[col - 1]![side], body.floor[col + 1]![side], body.belt[col]![side]];
    for (const p of pivots) for (const a of anchors) nb.beam(p, a, FRAME);
    for (const [i, j] of [
      [lf, lr],
      [uf, ur],
      [lf, uf],
      [lr, ur],
      [lf, ur],
      [lr, uf],
      [rack, lr],
      [rack, lf],
      [rack, ur],
    ] as const) {
      nb.beam(i, j, FRAME);
    }
    // The upright: ball joints, hub nodes, steering arm, braced together.
    const lower = at(0, 0.14, 0.8, 3);
    const upper = at(0, 0.5, 0.74, 3);
    const hubIn = at(0, 0.31, 0.76, 6);
    const hubOut = at(0, 0.31, 0.96, 6);
    const arm = at(-0.14, 0.3, 0.78, 3);
    const upright = [lower, upper, hubIn, hubOut, arm];
    for (let i = 0; i < upright.length; i++) for (let j = i + 1; j < upright.length; j++) nb.beam(upright[i]!, upright[j]!, UPRIGHT);
    // The wishbones and the tie rod.
    const arms = [nb.beam(lower, lf, ARM), nb.beam(lower, lr, ARM), nb.beam(upper, uf, ARM), nb.beam(upper, ur, ARM)];
    const steered = xw === AXLES.front;
    const tie = nb.beam(rack, arm, steered ? { ...TIE, kind: HYDRO, hydro: -s * STEER } : TIE);
    // The coilover, and the bump stop beside it.
    const top = body.belt[col]![side];
    const coil = nb.beam(lower, top, { spring: COIL.spring, damp: COIL.damp });
    const length = Math.hypot(...[0, 1, 2].map((d) => nb.at(top)[d]! - nb.at(lower)[d]!));
    nb.beam(lower, top, { spring: COIL.bump, damp: 1500, kind: SUPPORT, precompression: (length - COIL.gap) / length });
    const wheel = new NodeWheel(nb, hubIn, hubOut, place([xw, 0.31, s * 0.86]), [0, 0, s], [0, 1, 0], s, spec);
    corners.push({ wheel, upright: [lower, upper, arm], pivots: [lf, lr, uf, ur], arms, tie, coil });
  }
  return corners;
}

/** The car on beam suspension and node wheels: the second and third models. */
export class NodeCar extends SoftCar {
  readonly corners4: Corner[];
  private readonly label: string;

  constructor(start: V3, drive: Layout, spec: WheelSpec, label: string) {
    // The corners' nodes: per corner five pivots (20 kg), the upright (21 kg) and the tread.
    const corner = 20 + 21 + 2 * spec.rays * spec.treadMass;
    super(start, MASS - 4 * corner, drive);
    this.label = label;
    this.corners4 = buildCorners(this.nb, this.body, (p) => this.place(p), spec);
  }

  /** Preloads each coilover to carry its corner's share of the sprung weight at the built height. */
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
    const unsprung = 21 + 2 * this.corners4[0]!.wheel.spec.rays * this.corners4[0]!.wheel.spec.treadMass;
    this.corners4.forEach((c, i) => {
      const axle = i < 2 ? (x - AXLES.rear) / span : (AXLES.front - x) / span;
      const load = (m * G * axle) / 2 - unsprung * G;
      nb.rest[c.coil] = nb.first[c.coil]! + load / COIL.spring;
    });
  }

  protected spinUp(speed: number): void {
    const nb = this.nb;
    for (const c of this.corners4) {
      const w = c.wheel;
      const hx = 0.5 * (nb.x[3 * w.hubIn]! + nb.x[3 * w.hubOut]!);
      const hy = 0.5 * (nb.x[3 * w.hubIn + 1]! + nb.x[3 * w.hubOut + 1]!);
      const omega = speed / w.spec.radius;
      for (const i of w.tread) {
        nb.v[3 * i] = nb.v[3 * i]! + omega * (nb.x[3 * i + 1]! - hy);
        nb.v[3 * i + 1] = nb.v[3 * i + 1]! - omega * (nb.x[3 * i]! - hx);
      }
    }
  }

  protected wheelSpins(): number[] {
    return this.corners4.map((c) => c.wheel.spin(this.nb));
  }

  protected corners(dt: number, c: Controls, shaftTorque: number): void {
    const nb = this.nb;
    this.corners4.forEach((corner, i) => {
      const drive = this.shares[i]! * shaftTorque;
      this.drives[i] = drive;
      corner.wheel.air(nb, dt);
      corner.wheel.torque(nb, drive, corner.pivots);
      corner.wheel.brake(nb, dt, this.brakeOn(i, c), corner.upright);
    });
  }

  wheels(): WheelDraw[] {
    return this.corners4.map((c) => ({ kind: "node", wheel: c.wheel }));
  }

  grounded(): number {
    const nb = this.nb;
    return this.corners4.filter((c) => c.wheel.tread.some((i) => inside(nb.x[3 * i]!, nb.x[3 * i + 1]! - 0.01, nb.x[3 * i + 2]!) !== null)).length;
  }

  info(): string[] {
    const nb = this.nb;
    const bent = this.corners4.filter((c) => [...c.arms, c.tie].some((b) => nb.broken[b] || nb.bent(b) > 0.005)).length;
    const pressure = this.corners4[0]!.wheel.spec.pressure > 0 ? `tyres ${this.corners4.map((c) => (c.wheel.burst ? "burst" : `${Math.round(c.wheel.pressure / 6894.76)} psi`)).join(", ")}` : "";
    return [`${this.label}: ${nb.nodes} nodes, ${nb.beams} beams`, `${this.box.gear()}, ${Math.round(this.box.engine.omega * 9.549)} rpm`, bent > 0 ? `suspension bent at ${bent} corner${bent > 1 ? "s" : ""}` : "suspension straight", pressure].filter((s) => s !== "");
  }
}
