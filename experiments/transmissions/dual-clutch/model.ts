// A dual-clutch gearbox: two gearboxes in one. The odd gears (1, 3, 5) sit
// on one input shaft, the even gears (2, 4, 6) on another, each shaft with
// its own clutch. While one clutch drives, the gearbox has already engaged
// the next gear on the other shaft (preselection); a change is then just one
// clutch letting go while the other takes hold, about 0.2 s with no break
// in the drive. Six gears, 3.46 to 0.65, and a 4.12 final drive; 96% of the
// power reaches the wheels (no converter).
//
// The handover is metered as in an automatic: the on-coming clutch takes
// the engine's torque over as the off-going one releases (the torque phase),
// then slips the engine down to the new gear's speed (the inertia phase),
// with the engine's torque cut meanwhile so the change does not jolt.
// From rest the first-gear clutch slips like a manual's, its grip rising
// with the engine's speed (launch), and with the brake held it creeps.

import { couple, Engine, RPM } from "../shared/powertrain.ts";
import { TYRE } from "../shared/tyre.ts";
import { brakeWheels, type Controls, type Device, type Drivetrain, force, REAR_WHEELS } from "../shared/vehicle.ts";

export const RATIOS = [3.46, 2.05, 1.3, 0.97, 0.78, 0.65];
export const FINAL = 4.12;
export const EFFICIENCY = 0.96;
/** Each clutch's capacity (N m), each input shaft's inertia (kg m²), and the handover's length (s). */
const CLUTCH = 450;
const SHAFT = 0.015;
export const HANDOVER = 0.2;

export class DualClutch implements Drivetrain {
  engine = new Engine();
  wheels = 0;
  wheelTorque = 0;
  heat = 0;
  /** The driving gear (index) and the one preselected on the other shaft. */
  gearIndex = 0;
  preselected = 1;
  private from: number | null = null;
  private shiftTime = 0;
  private settle = 0;
  /** Whether the launch is over (the first clutch has locked once). */
  private launched = false;
  private torques: [number, number] = [0, 0];
  private capacities: [number, number] = [0, 0];
  private locked = -1;

  reset(speed: number): void {
    this.engine = new Engine();
    this.wheels = speed / TYRE.radius;
    this.gearIndex = 0;
    this.preselected = 1;
    this.from = null;
    this.launched = speed > 1;
    this.heat = 0;
  }

  private overall(i: number): number {
    return RATIOS[i]! * FINAL;
  }

  /** Which clutch (0: odd gears, 1: even) drives a gear index. */
  private static shaft(i: number): 0 | 1 {
    return (i % 2) as 0 | 1;
  }

  step(dt: number, c: Controls, roadTorque: number, brake: number): void {
    this.decide(c, dt);
    if (this.from !== null) this.shiftTime += dt;
    // While the on-coming clutch slows the engine to its new speed (the
    // inertia phase), the engine's torque is cut (its ignition retarded) and
    // the clutch holds the torque it carried before: the engine's spinning
    // energy then does the synchronising, instead of jolting the car.
    const inertiaPhase = this.from !== null && this.shiftTime >= 0.6 * HANDOVER;
    const te = this.engine.torque(inertiaPhase ? c.throttle * 0.1 : c.throttle, dt);
    const caps: [number, number] = [0, 0];
    const active = DualClutch.shaft(this.gearIndex);
    const rpm = this.engine.omega * RPM;
    if (this.from !== null) {
      const t = this.shiftTime;
      const carry = Math.max(Math.abs(te), c.throttle * Engine.full(this.engine.omega)) + 30;
      const on = Math.min(1, t / (0.6 * HANDOVER)) * carry;
      const off = t < 0.6 * HANDOVER ? Math.max(0, 1.3 * Math.abs(te) - on) : 0;
      caps[active] = on;
      caps[DualClutch.shaft(this.from)] = off;
    } else if (!this.launched) {
      // Launch: the first clutch's grip rises with the engine's speed; at idle
      // it carries a little, so the car creeps like an automatic once the
      // brake is off (and hardly pulls against it while it is on).
      // Below idle the creep backs off, so it cannot stall the engine.
      const grip = Math.max(0, Math.min(1, (rpm - 1300) / 1500));
      const creep = (c.brake > 0 ? 6 : 22) * Math.max(0, Math.min(1, (rpm - 600) / 200));
      caps[active] = Math.max(CLUTCH * grip * grip, creep);
    } else caps[active] = CLUTCH;
    // The shafts' gears: the driving one and the other (the gear being left,
    // or the one preselected).
    const gears: [number, number] = [0, 0];
    gears[active] = this.gearIndex;
    gears[1 - active] = this.from ?? this.preselected;
    const ratios = gears.map((g) => this.overall(g)) as [number, number];
    const loss = (1 - EFFICIENCY) * Math.abs(this.wheelTorque) * Math.sign(this.wheels);
    const res = couple(
      dt,
      { omega: this.engine.omega, inertia: this.engine.inertia, torque: te },
      { omega: this.wheels, inertia: REAR_WHEELS + SHAFT * (ratios[0] ** 2 + ratios[1] ** 2), torque: roadTorque - loss },
      [
        { capacity: caps[0], ratio: ratios[0] },
        { capacity: caps[1], ratio: ratios[1] },
      ],
    );
    this.engine.omega = res.driving;
    this.wheels = res.driven;
    this.heat += res.heat;
    this.torques = [res.torques[0] ?? 0, res.torques[1] ?? 0];
    this.capacities = caps;
    this.locked = res.locked;
    if (res.locked === active && !this.launched && this.wheels > 1) this.launched = true;
    if (this.from !== null && res.locked === active && this.shiftTime >= 0.6 * HANDOVER) this.from = null;
    else if (this.from !== null && this.shiftTime > 4 * HANDOVER) this.from = null;
    if (brake > 0) {
      const r = ratios[active];
      const joined = res.locked === active ? this.engine.inertia * r * r : 0;
      this.wheels = brakeWheels(this.wheels, brake, REAR_WHEELS + joined, dt);
      if (res.locked === active) this.engine.omega = this.wheels * r;
    }
    if (this.wheels * TYRE.radius < 0.5 && this.gearIndex === 0) this.launched = false;
    this.engine.check();
    if (this.engine.stalled) this.engine.start();
    this.wheelTorque = (this.torques[0] * ratios[0] + this.torques[1] * ratios[1]) * EFFICIENCY;
  }

  /** The schedule (as the automatic's, without a converter), and preselection. */
  private decide(c: Controls, dt: number): void {
    this.settle -= dt;
    const rpm = this.engine.omega * RPM;
    if (this.from === null && this.settle <= 0 && this.launched) {
      const up = 1900 + 4700 * c.throttle;
      const down = 1100 + 1800 * c.throttle;
      if (this.gearIndex < RATIOS.length - 1 && rpm > up) this.change(this.gearIndex + 1);
      else if (this.gearIndex > 0 && rpm < down && this.wheels * this.overall(this.gearIndex - 1) * RPM < 6200) this.change(this.gearIndex - 1);
    }
    // Preselect: the next gear up while accelerating, down while slowing.
    if (this.from === null) {
      const next = c.throttle > 0.2 ? this.gearIndex + 1 : this.gearIndex - 1;
      this.preselected = Math.max(0, Math.min(RATIOS.length - 1, next));
      if (DualClutch.shaft(this.preselected) === DualClutch.shaft(this.gearIndex)) this.preselected = Math.min(RATIOS.length - 1, this.gearIndex + 1);
    }
  }

  private change(to: number): void {
    this.from = this.gearIndex;
    this.gearIndex = to;
    this.shiftTime = 0;
    this.settle = HANDOVER + 0.6;
  }

  gear(): string {
    return String(this.gearIndex + 1);
  }

  engineSpeed(): number {
    return this.engine.omega;
  }

  status(): string {
    if (this.from !== null) return `handing over ${this.from + 1} → ${this.gearIndex + 1}`;
    if (!this.launched) return "launch: first-gear clutch slipping";
    return `${this.preselected + 1} preselected on the ${DualClutch.shaft(this.preselected) === 0 ? "odd" : "even"} shaft`;
  }

  devices(): Device[] {
    const active = DualClutch.shaft(this.gearIndex);
    const state = (k: 0 | 1): Device["state"] => (this.capacities[k] <= 0 ? "open" : this.locked === k ? "locked" : "slipping");
    return [
      { name: "Engine", speed: this.engine.omega, torque: this.torques[0] + this.torques[1], state: "rigid", note: "" },
      { name: "Clutch 1", speed: this.wheels * this.overall(active === 0 ? this.gearIndex : (this.from ?? this.preselected)), torque: this.torques[0], state: state(0), note: "odd gears" },
      { name: "Clutch 2", speed: this.wheels * this.overall(active === 1 ? this.gearIndex : (this.from ?? this.preselected)), torque: this.torques[1], state: state(1), note: "even gears" },
      { name: "Gearbox", speed: this.wheels * FINAL, torque: this.wheelTorque / FINAL, state: "rigid", note: `${this.gearIndex + 1} driving, ${this.preselected + 1} ready` },
      { name: "Final drive", speed: this.wheels, torque: this.wheelTorque, state: "rigid", note: `×${FINAL}` },
    ];
  }

  curves(): { label: string; points: [number, number][] }[] {
    return RATIOS.map((ratio, i) => {
      const overall = ratio * FINAL;
      const points: [number, number][] = [];
      for (let rpm = 1000; rpm <= 6800; rpm += 100) {
        const w = rpm / RPM;
        points.push([(w / overall) * TYRE.radius, force((Engine.full(w) - Engine.friction(w)) * overall * EFFICIENCY)]);
      }
      return { label: String(i + 1), points };
    });
  }
}

export function make(): Drivetrain {
  return new DualClutch();
}
