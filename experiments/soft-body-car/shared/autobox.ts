// The engine and gearbox upstream of the differentials, as one piece: the
// engine of Transmissions (powertrain.ts) through a torque converter and six
// automatic gears (4.17 to 0.69), changed instantly by a simple schedule.
// Its output is the propeller shaft's torque; the final drive (3.15) is in
// the differentials, so an axle gets the shaft's torque times 3.15.
//
// The converter's oil joins the engine to the shaft, so this needs no clutch
// to start and no solver: the engine's speed is a state of its own, and the
// shaft's speed comes from the wheels. (Differentials and Drive Layouts keep
// identical copies of this file.)

import { converter, Engine, RPM } from "./powertrain.ts";

export const RATIOS = [4.17, 2.34, 1.52, 1.14, 0.87, 0.69];
export const FINAL = 3.15;
export const EFFICIENCY = 0.93;

export class AutoBox {
  engine = new Engine();
  gearIndex = 0;
  private settle = 0;
  /** The shaft torque last step (N m), and the converter's torque ratio. */
  torque = 0;
  multiplication = 1;

  reset(shaftSpeed: number): void {
    this.engine = new Engine();
    this.gearIndex = 0;
    for (let g = RATIOS.length - 1; g >= 0; g--) {
      if (shaftSpeed * RATIOS[g]! * RPM > 1500 || g === 0) {
        this.gearIndex = g;
        break;
      }
    }
    this.engine.omega = Math.max(this.engine.idle, shaftSpeed * RATIOS[this.gearIndex]!);
    this.settle = 0;
  }

  /**
   * One step: the shaft's speed (rad/s, the gearbox's output) and the speed
   * the road implies for it (from the car's speed, as a gearbox controller
   * reads the wheel-speed sensors); returns the shaft's torque (N m).
   */
  step(dt: number, throttle: number, shaftSpeed: number, roadShaft = shaftSpeed): number {
    // The schedule: up at 1800 + 4600 × throttle rpm of the turbine (or the
    // engine near its limiter), down at 1100 + 1800 × throttle; changes are
    // instant, then it waits 0.8 s. It reads no more than 30% above the
    // road's speed, so a spinning wheel does not change it up.
    this.settle -= dt;
    const turbine = shaftSpeed * RATIOS[this.gearIndex]!;
    if (this.settle <= 0) {
      const up = 1800 + 4600 * throttle;
      const down = 1100 + 1800 * throttle;
      const rpm = Math.min(shaftSpeed, 1.3 * roadShaft) * RATIOS[this.gearIndex]! * RPM;
      const limited = this.engine.omega * RPM > 6500 && rpm > up - 1500 && turbine <= 1.3 * roadShaft * RATIOS[this.gearIndex]!;
      if (this.gearIndex < RATIOS.length - 1 && (rpm > up || limited)) {
        this.gearIndex++;
        this.settle = 0.8;
      } else if (this.gearIndex > 0 && rpm < down && shaftSpeed * RATIOS[this.gearIndex - 1]! * RPM < 6200) {
        this.gearIndex--;
        this.settle = 0.8;
      }
    }
    const ratio = RATIOS[this.gearIndex]!;
    const tc = converter(this.engine.omega, shaftSpeed * ratio);
    this.engine.omega += (dt * (this.engine.torque(throttle, dt) - tc.pumpTorque)) / this.engine.inertia;
    this.engine.check();
    if (this.engine.stalled) this.engine.start();
    this.multiplication = tc.ratio;
    this.torque = tc.turbineTorque * ratio * EFFICIENCY;
    return this.torque;
  }

  gear(): string {
    return `D${this.gearIndex + 1}`;
  }
}
