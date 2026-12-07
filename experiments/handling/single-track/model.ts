// The nonlinear single-track model: still one wheel per axle, but each
// with the shared tyre (../shared/tyre.ts): the Magic Formula with combined
// slip and load sensitivity, its slips lagged so the car can stop and stand.
// The wheels spin: the engine drives the rear one, the brakes slow both,
// and the road's force on each tyre turns it back. Accelerating moves weight
// to the rear axle and braking to the front (m ax h / L), which changes how
// much each axle can grip.
//
// What that adds to the linear model, all near the limit:
// - limit understeer: the front axle saturates first and the car runs wide
//   however much more it is steered;
// - lift-off oversteer: lifting off the throttle in a fast corner moves
//   weight forwards, the rear loses grip and the car tightens its line;
// - power oversteer: driving the rear wheels hard uses up their friction
//   circle, they slide sideways, and the car can be held in a drift.
//
// Each axle's two tyres are treated as one: same slip, half the load each.

import { axleLoads, axleSurface, CAR } from "../shared/car.ts";
import { peakMu, peakSlip, type Surface, TYRE, TyreSlip } from "../shared/tyre.ts";
import {
  Body,
  brakeTorques,
  type Controls,
  driveTorque,
  num,
  type Params,
  type Pose,
  resistance,
  spin,
  type Vehicle,
  type WheelState,
} from "../shared/vehicle.ts";

/** How fast the body pitches onto its springs (s): weight transfer follows the acceleration with this lag. */
export const PITCH_LAG = 0.1;

const axle = (x: number): WheelState => ({ x, y: 0, steer: 0, fx: 0, fy: 0, load: 0, capacity: 1, slip: 0, tyres: 2 });

export class SingleTrack extends Body implements Vehicle {
  readonly tyreless = false;
  wheels: WheelState[] = [axle(CAR.a), axle(-CAR.b)];
  private front = new TyreSlip();
  private rear = new TyreSlip();
  /** Wheel speeds (rad/s) and the acceleration the weight transfer follows (m/s²). */
  private spinF = 0;
  private spinR = 0;
  private pitch = 0;

  reset(pose: Pose): void {
    this.place(pose);
    this.front.reset();
    this.rear.reset();
    this.spinF = this.spinR = pose.speed / TYRE.radius;
    this.pitch = 0;
  }

  step(dt: number, c: Controls, s: Surface, params: Params): void {
    const delta = c.steer;
    this.steer = delta;
    const sf = axleSurface(s, num(params, "frontStiffness", CAR.frontStiffness));
    const sr = axleSurface(s, num(params, "rearStiffness", CAR.rearStiffness));
    // Axle loads with the weight moved by the (lagged) acceleration.
    this.pitch += (this.ax - this.pitch) * Math.min(1, dt / PITCH_LAG);
    const [staticF, staticR] = axleLoads();
    const transfer = (CAR.mass * this.pitch * CAR.cgHeight) / CAR.wheelbase;
    const loadF = Math.max(0, staticF - transfer);
    const loadR = Math.max(0, staticR + transfer);
    // Each axle's velocity over the ground, in its wheel's frame.
    const cs = Math.cos(delta);
    const sn = Math.sin(delta);
    const vyF = this.v + CAR.a * this.r;
    const [fx1, fy1] = this.front.update(dt, cs * this.u + sn * vyF, -sn * this.u + cs * vyF, this.spinF * TYRE.radius, sf, loadF / 2);
    const [rx1, ry1] = this.rear.update(dt, this.u, this.v - CAR.b * this.r, this.spinR * TYRE.radius, sr, loadR / 2, CAR.rearGrip);
    const fxF = 2 * fx1;
    const fyF = 2 * fy1;
    const fxR = 2 * rx1;
    const fyR = 2 * ry1;
    // The wheels: the road's force turns them back, the engine drives the
    // rear, the brakes hold both (two wheels' inertia and brakes per axle).
    const [brakeF, brakeR] = brakeTorques(c);
    this.spinF = spin(this.spinF, -fxF * TYRE.radius, 2 * brakeF, 2 * TYRE.inertia, dt);
    this.spinR = spin(this.spinR, driveTorque(c.throttle, this.spinR) - fxR * TYRE.radius, 2 * brakeR, 2 * TYRE.inertia, dt);
    // The body.
    const bx = cs * fxF - sn * fyF;
    const by = sn * fxF + cs * fyF;
    this.integrate(dt, bx + fxR + resistance(this.u), by + fyR, CAR.a * by - CAR.b * fyR);
    const front = this.wheels[0]!;
    const rear = this.wheels[1]!;
    Object.assign(front, {
      steer: delta,
      fx: fxF,
      fy: fyF,
      load: loadF,
      capacity: peakMu(sf, loadF / 2) * loadF,
      slip: Math.hypot(this.front.sx, this.front.sy) / peakSlip(sf),
    });
    Object.assign(rear, {
      fx: fxR,
      fy: fyR,
      load: loadR,
      capacity: peakMu(sr, loadR / 2) * CAR.rearGrip * loadR,
      slip: Math.hypot(this.rear.sx, this.rear.sy) / peakSlip(sr),
    });
  }
}

export function make(): Vehicle {
  return new SingleTrack();
}
