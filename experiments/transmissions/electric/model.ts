// An electric motor on one fixed reduction: no clutch, no gears. A motor
// gives its full torque from standstill (here 310 N m) up to its base speed,
// then constant power (150 kW) to 15,000 rpm: the hyperbola a gearbox only
// approximates with steps is the motor's own curve. One 9:1 reduction then
// covers everything from rest to 180 km/h, 97% efficient. Lifting off
// regenerates gently, as engine braking would.
//
// The comparison is the point: the same car and the same 0–100 km/h run,
// with the engine's 147 kW peak and the motor's 150 kW.

import { Motor, RPM } from "../shared/powertrain.ts";
import { TYRE } from "../shared/tyre.ts";
import { brakeWheels, type Controls, type Device, type Drivetrain, force, REAR_WHEELS } from "../shared/vehicle.ts";

export const REDUCTION = 9;
export const EFFICIENCY = 0.97;

export class Electric implements Drivetrain {
  motor = new Motor();
  wheels = 0;
  wheelTorque = 0;
  heat = 0;
  private torque = 0;

  reset(speed: number): void {
    this.motor = new Motor();
    this.wheels = speed / TYRE.radius;
    this.motor.omega = this.wheels * REDUCTION;
  }

  step(dt: number, c: Controls, roadTorque: number, brake: number): void {
    this.torque = this.motor.torque(c.throttle);
    const inertia = REAR_WHEELS + this.motor.inertia * REDUCTION * REDUCTION;
    // Losses: 3% of the torque through the reduction, against the motion.
    const drive = this.torque * REDUCTION;
    const loss = (1 - EFFICIENCY) * Math.abs(drive) * Math.sign(this.wheels);
    this.wheels += (dt * (drive - loss + roadTorque)) / inertia;
    if (brake > 0) this.wheels = brakeWheels(this.wheels, brake, inertia, dt);
    this.motor.omega = this.wheels * REDUCTION;
    this.wheelTorque = drive * EFFICIENCY;
  }

  gear(): string {
    return "–";
  }

  engineSpeed(): number {
    return this.motor.omega;
  }

  status(): string {
    const w = Math.abs(this.motor.omega);
    return w * this.motor.maxTorque < this.motor.maxPower ? "full torque (below base speed)" : "full power (above base speed)";
  }

  devices(): Device[] {
    return [
      { name: "Motor", speed: this.motor.omega, torque: this.torque, state: "rigid", note: "" },
      { name: "Reduction", speed: this.wheels, torque: this.wheelTorque, state: "rigid", note: `×${REDUCTION}` },
    ];
  }

  curves(): { label: string; points: [number, number][] }[] {
    const points: [number, number][] = [];
    for (let rpm = 0; rpm <= 15000; rpm += 200) {
      const w = rpm / RPM;
      const torque = Math.min(this.motor.maxTorque, this.motor.maxPower / Math.max(w, 1));
      points.push([(w / REDUCTION) * TYRE.radius, force(torque * REDUCTION * EFFICIENCY)]);
    }
    return [{ label: "EV", points }];
  }
}

export function make(): Drivetrain {
  return new Electric();
}
