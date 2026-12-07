// What every Soft-Body Car shares: the body of nodes and beams (body.ts),
// built where its run starts; the engine and automatic gearbox of the
// drivetrain experiments (autobox.ts) driving the rear, front or all four
// wheels through open differentials; the brakes; the air's drag; and one
// step of the node-beam solver (nodebeam.ts) with the course's contacts
// (course.ts). A model adds its wheels: what each corner does to the nodes
// in `corners`, and how the view should draw them.

import { AutoBox, FINAL } from "./autobox.ts";
import { type Body, buildBody, dotV, frameOf } from "./body.ts";
import { collide, collidePole, contactEnergy } from "./course.ts";
import type { Controls } from "./controls.ts";
import { NodeBeam, type V3 } from "./nodebeam.ts";
import type { NodeWheel } from "./wheel.ts";

export type Layout = "Rear" | "Front" | "All";

/** Each wheel's share of the gearbox's torque: front left, front right, rear left, rear right (open differentials; 40 : 60 between the axles). */
export const SHARES: Record<Layout, number[]> = {
  Rear: [0, 0, 0.5, 0.5],
  Front: [0.5, 0.5, 0, 0],
  All: [0.2, 0.2, 0.3, 0.3],
};

/** The car's mass (kg); the brakes' torque (N m, all four at full pedal, 70% at the front) and the handbrake's (rear); the air's drag (N per (m/s)²). */
export const MASS = 1400;
export const BRAKES = { torque: 6000, front: 0.7, handbrake: 2500 };
const DRAG = 0.42;

/** How the view draws a wheel: a rigid wheel's pose, or a node wheel's own nodes. */
export type WheelDraw = { kind: "ray"; centre: V3; axle: V3; up: V3; angle: number; radius: number; width: number } | { kind: "node"; wheel: NodeWheel };

export function layout(name: unknown): Layout {
  return name === "Front" || name === "All" ? name : "Rear";
}

export abstract class SoftCar {
  readonly nb = new NodeBeam();
  readonly body: Body;
  readonly box = new AutoBox();
  readonly shares: number[];
  readonly start: V3;
  /** Time since the launch (s); whether the step has blown up. */
  time = 0;
  blown = false;
  /** The energy account at the launch (J), and how far it has drifted since (J): a stable step creates none. */
  private launched = 0;
  created = 0;
  private steps = 0;
  /** Each wheel's spin (rad/s) and drive torque (N m), as last stepped; the shaft's speed (rad/s). */
  spins = [0, 0, 0, 0];
  drives = [0, 0, 0, 0];

  /** Builds the body at `start` with `bodyMass` of the car's mass on it; the subclass adds its corners and calls `finish`. */
  constructor(start: V3, bodyMass: number, drive: Layout) {
    this.start = start;
    this.shares = SHARES[drive];
    this.body = buildBody(this.nb, (p) => this.place(p), bodyMass);
  }

  /** A place in the car's axes, where the car is built. */
  place(p: V3): V3 {
    return [this.start[0] + p[0], this.start[1] + p[1], this.start[2] + p[2]];
  }

  /** Ends the build: settles the car on its wheels at rest for `settle` s, then sets it moving at `speed` (m/s) along x. */
  finish(speed: number, settle = 1.2): void {
    this.nb.finish();
    this.tune();
    this.nb.setBase();
    const dt = 1 / 2000;
    const still: Controls = { steer: 0, throttle: 0, brake: 1, handbrake: 0 };
    for (let t = 0; t < settle; t += dt) this.step(dt, still);
    this.nb.launch([speed, 0, 0]);
    this.spinUp(speed);
    this.box.reset((speed / 0.31) * FINAL);
    this.time = 0;
    this.launched = this.nb.total(contactEnergy(this.nb));
    this.created = 0;
  }

  /** After the nodes are fixed: anything that depends on the car's mass (a spring's preload). */
  protected tune(): void {}

  /** Sets the wheels turning for a car rolling at `speed`. */
  protected abstract spinUp(speed: number): void;

  /** What the wheels do this step: their forces on the nodes, from the controls; fills `spins` and `drives`. */
  protected abstract corners(dt: number, c: Controls, shaftTorque: number): void;

  /** How fast the driven wheels turn, as the gearbox sees them (rad/s at the wheels). */
  protected abstract wheelSpins(): number[];

  /** How the view draws the wheels. */
  abstract wheels(): WheelDraw[];

  /** How many wheels touch the ground. */
  abstract grounded(): number;

  /** Lines for the panel. */
  abstract info(): string[];

  /** One step of dt with the controls. */
  step(dt: number, c: Controls): void {
    const nb = this.nb;
    nb.input = c.steer;
    nb.clear();
    nb.beamForces();
    // The gearbox turns at its driven wheels' average speed.
    this.spins = this.wheelSpins();
    const shaft = this.shares.reduce((s, k, i) => s + k * this.spins[i]!, 0) * FINAL;
    const speed = this.speed();
    const torque = this.box.step(dt, c.throttle, shaft, (Math.max(0, speed) / 0.31) * FINAL) * FINAL;
    this.corners(dt, c, torque);
    // The air's drag on the body, shared over its nodes by mass.
    const { velocity } = frameOf(nb, this.body);
    const v = Math.hypot(...velocity);
    if (v > 0.1) {
      const mass = this.body.nodes.reduce((s, i) => s + nb.m[i]!, 0);
      for (const i of this.body.nodes) {
        const share = (-DRAG * v * nb.m[i]!) / mass;
        nb.push(i, share * velocity[0], share * velocity[1], share * velocity[2]);
      }
    }
    collide(nb, dt);
    collidePole(nb);
    nb.integrate(dt);
    this.time += dt;
    if (!nb.sane() || this.scattered()) this.blown = true;
    // Every 50 steps, the energy account: an explicit step too long for
    // its beams pumps energy in (and plastic flow may burn it as fast, so
    // the car melts rather than flies apart). Past 20 kJ created, or a
    // quarter of what it set off with, it has blown up.
    if (++this.steps % 50 === 0 && this.launched !== 0) {
      this.created = nb.total(contactEnergy(nb)) - this.launched;
      if (this.created > Math.max(20000, 0.25 * Math.abs(this.launched))) this.blown = true;
    }
  }

  /** Whether the body has flown apart: a node more than 6 m from the body's centre (the car is 4.4 m long). */
  private scattered(): boolean {
    const { centre } = frameOf(this.nb, this.body);
    return this.body.nodes.some((i) => Math.hypot(this.nb.x[3 * i]! - centre[0], this.nb.x[3 * i + 1]! - centre[1], this.nb.x[3 * i + 2]! - centre[2]) > 6);
  }

  /** Whether the car has hit something hard (5 kJ bent for good). */
  crashed(): boolean {
    return this.nb.energy.plastic > 5000;
  }

  /** Speed along the car's heading (m/s). */
  speed(): number {
    const f = frameOf(this.nb, this.body);
    return dotV(f.velocity, f.forward);
  }

  /** The brake torque (N m) on wheel i for the controls. */
  protected brakeOn(i: number, c: Controls): number {
    const share = i < 2 ? BRAKES.front / 2 : (1 - BRAKES.front) / 2;
    return c.brake * BRAKES.torque * share + (i >= 2 ? c.handbrake * BRAKES.handbrake : 0);
  }
}
