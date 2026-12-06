// A continuously variable transmission: no gears, a ratio that slides
// smoothly from 2.4 to 0.4 (a 5.4 final drive behind it). In a belt CVT a
// steel belt runs between two pulleys whose halves move apart and together,
// changing the diameters the belt runs at.
//
// The point is the engine's speed: floor the throttle and the ratio sets
// itself so the engine sits at the speed of its peak power while the car
// gathers speed, with no steps; at light throttle it holds the engine low,
// where it burns least. The ratio moves at most 1.5 a second. The belt and
// its pump cost more than gears do: 88% of the power reaches the wheels. A
// wet clutch starts the car, its grip rising with the engine's speed.

import { couple, Engine, RPM } from "../shared/powertrain.ts";
import { TYRE } from "../shared/tyre.ts";
import { brakeWheels, type Controls, type Device, type Drivetrain, force, REAR_WHEELS } from "../shared/vehicle.ts";

export const LOW = 2.4;
export const HIGH = 0.4;
export const FINAL = 5.4;
export const EFFICIENCY = 0.88;
/** How fast the ratio may change (per second), the launch clutch's capacity (N m), the variator's inertia at its input (kg m²). */
const RATE = 1.5;
const CLUTCH = 400;
const PULLEYS = 0.03;

/** The engine speed (rad/s) the CVT aims for at a throttle: peak power when floored. */
export function targetSpeed(throttle: number): number {
  const peak = Engine.peakPower()[1];
  return 1300 / RPM + (peak - 1300 / RPM) * Math.max(0, throttle) ** 0.7;
}

export class Cvt implements Drivetrain {
  engine = new Engine();
  wheels = 0;
  wheelTorque = 0;
  heat = 0;
  /** The variator's ratio (input speed / output speed, before the final drive). */
  ratio = LOW;
  private launched = false;
  private clutchTorque = 0;
  private locked = false;
  private capacity = 0;

  reset(speed: number): void {
    this.engine = new Engine();
    this.wheels = speed / TYRE.radius;
    this.ratio = LOW;
    this.launched = speed > 1;
    this.heat = 0;
  }

  step(dt: number, c: Controls, roadTorque: number, brake: number): void {
    const te = this.engine.torque(c.throttle, dt);
    // The ratio that would put the engine at its target, approached at the
    // variator's rate.
    if (this.launched) {
      const want = Math.max(HIGH, Math.min(LOW, targetSpeed(c.throttle) / Math.max(this.wheels * FINAL, 1e-3)));
      this.ratio += Math.max(-RATE * dt, Math.min(RATE * dt, want - this.ratio));
    } else this.ratio = LOW;
    const r = this.ratio * FINAL;
    const rpm = this.engine.omega * RPM;
    const grip = Math.max(0, Math.min(1, (rpm - 1300) / 1800));
    // At idle the clutch carries a little, so the car creeps with the brake
    // off; below idle it backs off, so it cannot stall the engine.
    const creep = (c.brake > 0 ? 6 : 22) * Math.max(0, Math.min(1, (rpm - 600) / 200));
    this.capacity = this.launched ? CLUTCH : Math.max(CLUTCH * grip * grip, creep);
    const loss = (1 - EFFICIENCY) * Math.abs(this.wheelTorque) * Math.sign(this.wheels);
    const res = couple(
      dt,
      { omega: this.engine.omega, inertia: this.engine.inertia, torque: te },
      { omega: this.wheels, inertia: REAR_WHEELS + PULLEYS * r * r, torque: roadTorque - loss },
      [{ capacity: this.capacity, ratio: r }],
    );
    this.engine.omega = res.driving;
    this.wheels = res.driven;
    this.heat += res.heat;
    this.locked = res.locked === 0;
    this.clutchTorque = res.torques[0] ?? 0;
    if (this.locked && this.wheels > 1) this.launched = true;
    if (brake > 0) {
      const joined = this.locked ? this.engine.inertia * r * r : 0;
      this.wheels = brakeWheels(this.wheels, brake, REAR_WHEELS + PULLEYS * r * r + joined, dt);
      if (this.locked) this.engine.omega = this.wheels * r;
    }
    if (this.wheels * TYRE.radius < 0.5) this.launched = false;
    this.engine.check();
    if (this.engine.stalled) this.engine.start();
    this.wheelTorque = this.clutchTorque * r * EFFICIENCY;
  }

  gear(): string {
    return `×${this.ratio.toFixed(2)}`;
  }

  engineSpeed(): number {
    return this.engine.omega;
  }

  status(): string {
    if (!this.launched) return "launch clutch slipping";
    if (this.ratio <= HIGH + 1e-3) return "ratio at its highest (0.4)";
    return `holding the engine at ${Math.round(this.engine.omega * RPM)} rpm`;
  }

  devices(): Device[] {
    const r = this.ratio * FINAL;
    return [
      { name: "Engine", speed: this.engine.omega, torque: this.clutchTorque, state: "rigid", note: "" },
      { name: "Clutch", speed: this.wheels * r, torque: this.clutchTorque, state: this.capacity <= 6 ? "open" : this.locked ? "locked" : "slipping", note: this.launched ? "" : "launch" },
      { name: "Variator", speed: this.wheels * FINAL, torque: this.clutchTorque * this.ratio, state: "rigid", note: `×${this.ratio.toFixed(2)}` },
      { name: "Final drive", speed: this.wheels, torque: this.wheelTorque, state: "rigid", note: `×${FINAL}` },
    ];
  }

  curves(): { label: string; points: [number, number][] }[] {
    // At full throttle: the engine at peak power as long as the ratio can
    // hold it there (a hyperbola), the ends of the ratio range beyond.
    const [power, speed] = Engine.peakPower();
    const points: [number, number][] = [];
    for (let v = 0.5; v < 75; v += 0.5) {
      const ratio = Math.max(HIGH, Math.min(LOW, speed / ((v / TYRE.radius) * FINAL)));
      const w = (v / TYRE.radius) * FINAL * ratio;
      if (w * RPM > 6800) break;
      // Net of the engine's own friction, as the clutch sees it.
      const torque = (ratio === LOW || ratio === HIGH ? Engine.full(w) : power / speed) - Engine.friction(w);
      points.push([v, force(torque * ratio * FINAL * EFFICIENCY)]);
    }
    return [{ label: "CVT", points }];
  }
}

export function make(): Drivetrain {
  return new Cvt();
}
