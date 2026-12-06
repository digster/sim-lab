// The kinematic bicycle: no tyres and no forces sideways, only geometry.
// Both wheels of each axle merge into one, and each wheel rolls exactly
// where it points. The rear wheel's line and the front wheel's line then
// meet at the centre of the turn, so the car follows a circle of radius
// L / tan δ (about its rear axle) at any speed:
//
//     β = atan(b tan δ / L)        the centre of gravity's slip angle
//     ψ' = v cos β tan δ / L        yaw rate
//     x' = v cos(ψ + β),  y' = v sin(ψ + β)
//
// Right at parking speeds, and the reference the other models' yaw rate is
// compared with ("asked for by the steering"). At speed it corners at any
// lateral acceleration you ask of it.

import { CAR } from "../shared/car.ts";
import { TYRE } from "../shared/tyre.ts";
import { Body, type Controls, driveForce, type Pose, resistance, type Vehicle, type WheelState } from "../shared/vehicle.ts";

const axle = (x: number): WheelState => ({ x, y: 0, steer: 0, fx: 0, fy: 0, load: 0, capacity: 1, slip: 0, tyres: 2 });

export class KinematicBicycle extends Body implements Vehicle {
  readonly tyreless = true;
  wheels: WheelState[] = [axle(CAR.a), axle(-CAR.b)];
  /** Speed along the path of the centre of gravity (m/s). */
  private speedAlong = 0;

  reset(pose: Pose): void {
    this.place(pose);
    this.speedAlong = pose.speed;
    this.wheels[0]!.steer = 0;
  }

  step(dt: number, c: Controls): void {
    const delta = c.steer;
    this.steer = delta;
    this.wheels[0]!.steer = delta;
    const before = this.speedAlong;
    // Along the path: drive and resistance, then brakes that stop the car
    // but never drive it backwards. No tyres, so no limit to either.
    let v = before + (dt * (driveForce(c.throttle, before, TYRE.radius) + resistance(before))) / CAR.mass;
    const braking = (dt * (c.brake * CAR.brakeTorque + c.handbrake * CAR.handbrakeTorque)) / TYRE.radius / CAR.mass;
    v = v > 0 ? Math.max(0, v - braking) : Math.min(0, v + braking);
    this.speedAlong = v;
    const beta = Math.atan((CAR.b * Math.tan(delta)) / CAR.wheelbase);
    this.r = (v * Math.cos(beta) * Math.tan(delta)) / CAR.wheelbase;
    this.heading += this.r * dt;
    this.x += dt * v * Math.cos(this.heading + beta);
    this.y += dt * v * Math.sin(this.heading + beta);
    this.u = v * Math.cos(beta);
    this.v = v * Math.sin(beta);
    // What an accelerometer would read: along the path, and v times the
    // path's turning rate across it (β changes only with the steering).
    this.ax = (v - before) / dt;
    this.ay = v * this.r;
  }
}

export function make(): Vehicle {
  return new KinematicBicycle();
}
