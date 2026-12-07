// The two-track model: four wheels, each with its own load, slips, spin and
// shared tyre (../shared/tyre.ts). On top of the single-track model:
//
// - Lateral load transfer. Cornering at ay moves m ay h / t of load from
//   the inside wheels to the outside ones. The anti-roll bars decide how
//   that is shared between the axles: the axle that takes more of it
//   grips less as a pair (a tyre's grip grows more slowly than its load),
//   so stiffening the front bar makes the car understeer, the rear bar
//   oversteer. That is how cars are balanced.
// - Ackermann steering: the inside front wheel turns more, so both roll
//   round the same centre at parking speeds.
// - An open differential at the rear: both driven wheels get the same
//   torque, so the lightly loaded inside wheel spins up first when
//   accelerating out of a corner.
//
// Body roll and pitch are not simulated; the load transfer follows the
// accelerations with a short lag, as a sprung body would.

import { axleLoads, axleSurface, CAR } from "../shared/car.ts";
import { peakMu, peakSlip, type Surface, TYRE, TyreSlip } from "../shared/tyre.ts";
import {
  ackermann,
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

/** How fast the body rolls and pitches onto its springs (s). */
export const BODY_LAG = 0.12;

/** Front left, front right, rear left, rear right: positions in the body frame (m). */
const POSITIONS: [number, number][] = [
  [CAR.a, CAR.track / 2],
  [CAR.a, -CAR.track / 2],
  [-CAR.b, CAR.track / 2],
  [-CAR.b, -CAR.track / 2],
];

export class TwoTrack extends Body implements Vehicle {
  readonly tyreless = false;
  wheels: WheelState[] = POSITIONS.map(([x, y]) => ({ x, y, steer: 0, fx: 0, fy: 0, load: 0, capacity: 1, slip: 0, tyres: 1 }));
  private tyres = POSITIONS.map(() => new TyreSlip());
  private spins = [0, 0, 0, 0];
  /** The accelerations the load transfer follows (m/s²). */
  private lagX = 0;
  private lagY = 0;

  reset(pose: Pose): void {
    this.place(pose);
    for (const t of this.tyres) t.reset();
    this.spins = this.spins.map(() => pose.speed / TYRE.radius);
    this.lagX = this.lagY = 0;
  }

  /** The four wheels' loads (N) for the lagged accelerations: static, then fore-aft, then side to side. */
  loads(rollFront: number): number[] {
    const [staticF, staticR] = axleLoads();
    const pitch = (CAR.mass * this.lagX * CAR.cgHeight) / CAR.wheelbase;
    const roll = (CAR.mass * this.lagY * CAR.cgHeight) / CAR.track;
    // Cornering left (ay > 0), load moves to the right-hand wheels.
    return [
      staticF / 2 - pitch / 2 - rollFront * roll,
      staticF / 2 - pitch / 2 + rollFront * roll,
      staticR / 2 + pitch / 2 - (1 - rollFront) * roll,
      staticR / 2 + pitch / 2 + (1 - rollFront) * roll,
    ].map((l) => Math.max(0, l));
  }

  step(dt: number, c: Controls, s: Surface, params: Params): void {
    this.steer = c.steer;
    const [left, right] = ackermann(c.steer);
    const steers = [left, right, 0, 0];
    const surfaces = [
      axleSurface(s, num(params, "frontStiffness", CAR.frontStiffness)),
      axleSurface(s, num(params, "rearStiffness", CAR.rearStiffness)),
    ];
    const k = Math.min(1, dt / BODY_LAG);
    this.lagX += (this.ax - this.lagX) * k;
    this.lagY += (this.ay - this.lagY) * k;
    const loads = this.loads(num(params, "rollFront", CAR.rollFront));
    const [brakeF, brakeR] = brakeTorques(c);
    // An open differential: the same torque to each rear wheel.
    const drive = driveTorque(c.throttle, (this.spins[2]! + this.spins[3]!) / 2) / 2;
    let fx = 0;
    let fy = 0;
    let mz = 0;
    for (let i = 0; i < 4; i++) {
      const [x, y] = POSITIONS[i]!;
      const delta = steers[i]!;
      const cs = Math.cos(delta);
      const sn = Math.sin(delta);
      const surface = surfaces[i < 2 ? 0 : 1]!;
      // The wheel's velocity over the ground, in its own frame.
      const vx = this.u - this.r * y;
      const vy = this.v + this.r * x;
      const tyre = this.tyres[i]!;
      const grip = i < 2 ? 1 : CAR.rearGrip;
      const [tx, ty] = tyre.update(dt, cs * vx + sn * vy, -sn * vx + cs * vy, this.spins[i]! * TYRE.radius, surface, loads[i]!, grip);
      const driven = i >= 2 ? drive : 0;
      this.spins[i] = spin(this.spins[i]!, driven - tx * TYRE.radius, i < 2 ? brakeF : brakeR, TYRE.inertia, dt);
      const bx = cs * tx - sn * ty;
      const by = sn * tx + cs * ty;
      fx += bx;
      fy += by;
      mz += x * by - y * bx;
      Object.assign(this.wheels[i]!, {
        steer: delta,
        fx: tx,
        fy: ty,
        load: loads[i]!,
        capacity: peakMu(surface, loads[i]!) * grip * loads[i]!,
        slip: Math.hypot(tyre.sx, tyre.sy) / peakSlip(surface),
      });
    }
    this.integrate(dt, fx + resistance(this.u), fy, mz);
  }
}

export function make(): Vehicle {
  return new TwoTrack();
}
