// The linear bicycle model: each axle one wheel with a linear tyre, the
// lateral force proportional to its slip angle, with no limit.
//
//     αf = δ − (v + a r) / u,    αr = −(v − b r) / u
//     Fyf = Cf αf,               Fyr = Cr αr
//     m (v' + u r) = Fyf + Fyr,  Iz r' = a Fyf − b Fyr
//
// Cf and Cr are each axle's cornering stiffness: the shared tyre's slope at
// zero slip, at the axle's static load, times the axle's stiffness factor.
// In a steady turn of radius R this gives
//
//     δ = L / R + K ay,   K = (m / L) (b / Cf − a / Cr)
//
// the understeer gradient K. With K > 0 the car needs more steering the
// faster it corners (understeer), and its yaw rate for a given steer,
// u δ / (L + K u²), peaks at the characteristic speed √(L / K). With K < 0
// it oversteers, and above the critical speed √(−L / K) any disturbance
// grows: the car spins with the steering held still.
//
// The slip angles divide by the speed, so below 2 m/s the speed in them is
// held at 2 m/s: the model is for a car at speed.

import { axleLoads, axleSurface, CAR } from "../shared/car.ts";
import { peakMu, peakSlip, type Surface, TYRE } from "../shared/tyre.ts";
import { Body, type Controls, driveForce, num, type Params, type Pose, resistance, type Vehicle, type WheelState } from "../shared/vehicle.ts";

/** An axle's cornering stiffness (N/rad): its two tyres' slope at zero slip at their static load. */
export function axleStiffness(s: Surface, factor: number, axleLoad: number, grip = 1): number {
  const surface = axleSurface(s, factor);
  const perTyre = axleLoad / 2;
  return 2 * surface.b * surface.c * peakMu(surface, perTyre) * grip * perTyre;
}

/** The understeer gradient K (rad per m/s² of lateral acceleration) for axle stiffnesses Cf and Cr. */
export function understeerGradient(cf: number, cr: number): number {
  return (CAR.mass / CAR.wheelbase) * (CAR.b / cf - CAR.a / cr);
}

const axle = (x: number): WheelState => ({ x, y: 0, steer: 0, fx: 0, fy: 0, load: 0, capacity: 1, slip: 0, tyres: 2 });

export class LinearBicycle extends Body implements Vehicle {
  readonly tyreless = false;
  wheels: WheelState[] = [axle(CAR.a), axle(-CAR.b)];

  reset(pose: Pose): void {
    this.place(pose);
  }

  step(dt: number, c: Controls, s: Surface, params: Params): void {
    const delta = c.steer;
    this.steer = delta;
    const [loadF, loadR] = axleLoads();
    const cf = axleStiffness(s, num(params, "frontStiffness", CAR.frontStiffness), loadF);
    const cr = axleStiffness(s, num(params, "rearStiffness", CAR.rearStiffness), loadR, CAR.rearGrip);
    const u = Math.max(this.u, 2);
    const alphaF = delta - Math.atan((this.v + CAR.a * this.r) / u);
    const alphaR = -Math.atan((this.v - CAR.b * this.r) / u);
    const fyF = cf * alphaF;
    const fyR = cr * alphaR;
    // Drive at the rear axle, as a force: the linear model has no wheels to spin.
    const drive = driveForce(c.throttle, this.u, TYRE.radius);
    const fx = drive - fyF * Math.sin(delta) + resistance(this.u);
    const fy = fyF * Math.cos(delta) + fyR;
    const mz = CAR.a * fyF * Math.cos(delta) - CAR.b * fyR;
    this.integrate(dt, fx, fy, mz);
    // Brakes: they stop the car, never drive it backwards.
    const braking = (dt * (c.brake * CAR.brakeTorque + c.handbrake * CAR.handbrakeTorque)) / TYRE.radius / CAR.mass;
    this.u = this.u > 0 ? Math.max(0, this.u - braking) : Math.min(0, this.u + braking);
    // The view: forces against what real tyres could give (the linear ones
    // can exceed it, drawn red).
    const front = this.wheels[0]!;
    const rear = this.wheels[1]!;
    const sf = axleSurface(s, num(params, "frontStiffness", CAR.frontStiffness));
    const sr = axleSurface(s, num(params, "rearStiffness", CAR.rearStiffness));
    Object.assign(front, { steer: delta, fx: 0, fy: fyF, load: loadF, capacity: peakMu(sf, loadF / 2) * loadF, slip: Math.abs(Math.tan(alphaF)) / peakSlip(sf) });
    Object.assign(rear, { fx: drive, fy: fyR, load: loadR, capacity: peakMu(sr, loadR / 2) * CAR.rearGrip * loadR, slip: Math.abs(Math.tan(alphaR)) / peakSlip(sr) });
  }
}

export function make(): Vehicle {
  return new LinearBicycle();
}
