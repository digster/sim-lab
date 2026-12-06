// A manual gearbox and a friction clutch, worked by the driver.
//
// The clutch is a friction plate pressed against the flywheel by springs;
// the pedal takes the pressure off. Pedal up, it can carry 400 N m: more than
// the engine makes, so it locks and engine and wheels turn together through
// the gear. Pedal partly down, it slips at what it can carry, and the
// difference in speed times the torque is heat in the plate. Six gears,
// 3.62 to 0.76, and a 3.9 final drive; 95% of the power reaches the wheels.
//
// Everything is the driver's: let the clutch up too quickly with the engine
// too slow and the engine is dragged below its stall speed and dies (K
// restarts it); slip it at high revs and it heats; every change of gear
// takes the drive away while the clutch is down. The script pulls away by
// slipping the clutch to hold 2800 rpm until it locks, and changes up where
// the next gear pulls harder (or at the limiter).

import { bestShifts, type Coupled, couple, Engine, RPM } from "../shared/powertrain.ts";
import { TYRE } from "../shared/tyre.ts";
import { brakeWheels, type Controls, type Device, type Drivetrain, force, REAR_WHEELS } from "../shared/vehicle.ts";

export const RATIOS = [3.62, 2.19, 1.52, 1.16, 0.92, 0.76];
export const FINAL = 3.9;
export const EFFICIENCY = 0.95;
/** Clutch capacity with the pedal up (N m), and the gearbox input's inertia (kg m²). */
export const CLUTCH = 400;
const INPUT = 0.02;
/** The engine speed (rpm) the script holds while slipping the clutch to pull away. */
export const LAUNCH_RPM = 2800;

/** The clutch's capacity for a pedal position: it bites in the middle of the pedal's travel. */
export function capacity(pedal: number): number {
  const engaged = Math.max(0, Math.min(1, (0.85 - pedal) / 0.6));
  return CLUTCH * engaged * engaged;
}

/** Where the script changes up: engine speeds (rad/s) per gear. */
export const SHIFTS = bestShifts(RATIOS.map((r) => r * FINAL));

export class Manual implements Drivetrain {
  engine = new Engine();
  wheels = 0;
  wheelTorque = 0;
  heat = 0;
  lever: number | "N" = 1;
  clutchTorque = 0;
  locked = false;
  private pedal = 1;
  /** The script: what it is doing and for how long. */
  private phase: "ready" | "launch" | "drive" | "clutch-in" | "clutch-out" = "ready";
  private timer = 0;

  reset(speed: number): void {
    this.engine = new Engine();
    this.wheels = speed / TYRE.radius;
    this.lever = 1;
    this.pedal = 1;
    this.phase = "ready";
    this.timer = 0;
    this.heat = 0;
    this.clutchTorque = 0;
  }

  /** Overall ratio (engine speed / wheel speed) in the lever's gear, or 0 in neutral. */
  ratio(): number {
    return this.lever === "N" ? 0 : RATIOS[this.lever - 1]! * FINAL;
  }

  step(dt: number, c: Controls, roadTorque: number, brake: number): void {
    if (c.gear !== null) this.lever = c.gear;
    this.pedal = c.clutch;
    const te = this.engine.torque(c.throttle, dt);
    const r = this.ratio();
    // Gear losses: 5% of the torque the gears carry, against the motion.
    const loss = (1 - EFFICIENCY) * Math.abs(this.clutchTorque * r) * Math.sign(this.wheels);
    let res: Coupled;
    if (r === 0) {
      // Neutral: the engine spins free; the wheels roll on with the input shaft left behind.
      res = couple(dt, { omega: this.engine.omega, inertia: this.engine.inertia, torque: te }, { omega: this.wheels, inertia: REAR_WHEELS, torque: roadTorque }, []);
    } else {
      res = couple(
        dt,
        { omega: this.engine.omega, inertia: this.engine.inertia, torque: te },
        { omega: this.wheels, inertia: REAR_WHEELS + INPUT * r * r, torque: roadTorque - loss },
        [{ capacity: capacity(this.pedal), ratio: r }],
      );
    }
    this.engine.omega = res.driving;
    this.wheels = res.driven;
    this.clutchTorque = res.torques[0] ?? 0;
    this.locked = res.locked === 0;
    this.heat += res.heat;
    // The rear brakes: with the clutch locked they slow the engine too.
    if (brake > 0) {
      const joined = this.locked ? this.engine.inertia * r * r : 0;
      this.wheels = brakeWheels(this.wheels, brake, REAR_WHEELS + INPUT * r * r + joined, dt);
      if (this.locked) this.engine.omega = this.wheels * r;
    }
    this.engine.check();
    this.wheelTorque = this.clutchTorque * r * EFFICIENCY;
  }

  gear(): string {
    return this.engine.stalled ? "stall" : String(this.lever);
  }

  engineSpeed(): number {
    return this.engine.omega;
  }

  status(): string {
    if (this.engine.stalled) return "stalled: clutch down (C), neutral (N), then K to start";
    if (this.pedal > 0.15 && !this.locked && this.lever !== "N" && this.pedal < 0.95) return `clutch slipping: ${(this.heat / 1000).toFixed(1)} kJ of heat so far`;
    return "";
  }

  devices(): Device[] {
    const r = this.ratio();
    const g = this.lever === "N" ? 0 : RATIOS[this.lever - 1]!;
    return [
      { name: "Engine", speed: this.engine.omega, torque: this.clutchTorque, state: "rigid", note: this.engine.stalled ? "stalled" : "" },
      {
        name: "Clutch",
        speed: this.wheels * r,
        torque: this.clutchTorque,
        state: this.pedal > 0.95 || r === 0 ? "open" : this.locked ? "locked" : "slipping",
        note: `pedal ${Math.round(this.pedal * 100)}%`,
      },
      { name: "Gearbox", speed: this.wheels * FINAL, torque: this.clutchTorque * g, state: "rigid", note: this.lever === "N" ? "neutral" : `gear ${this.lever} ×${g}` },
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

  /** The script's clutch, lever and throttle. */
  script(dt: number, c: Controls, speed: number): Controls {
    this.timer += dt;
    const rpm = this.engine.omega * RPM;
    if (this.engine.stalled) {
      this.engine.start();
      return { ...c, throttle: 0, clutch: 1, gear: "N" };
    }
    if (c.brake > 0) {
      // Stopping, or waiting at the line: clutch down, first selected, and
      // when stopped, the revs held at the launch speed.
      this.phase = "ready";
      const hold = speed < 0.5 ? Math.max(0, Math.min(1, (LAUNCH_RPM - rpm) / 800)) : 0;
      return { ...c, throttle: hold, clutch: 1, gear: 1 };
    }
    switch (this.phase) {
      case "ready":
        this.phase = "launch";
        this.timer = 0;
        // Start from the clutch's bite point.
        return { ...c, clutch: 0.8, gear: 1 };
      case "launch": {
        // Both pedals, as a driver works them: the throttle holds the revs
        // near the launch speed, and the clutch comes up at a steady pace
        // that slows as the revs sag (and reverses below 1800 rpm).
        // Wheelspin is felt too: while the wheels slip more than 15%, the
        // clutch comes up no further (it is passing more than the tyres can
        // take). The launch ends once the clutch has locked with the wheels
        // gripping.
        const slip = (this.wheels * TYRE.radius - speed) / Math.max(speed, 2);
        if ((this.locked && slip < 0.15 && this.timer > 0.2) || this.timer > 3) this.phase = "drive";
        const hold = rpm < LAUNCH_RPM ? 1 : Math.max(0.3, 1 - (rpm - LAUNCH_RPM) / 1500);
        const pace = slip > 0.15 ? -0.6 : Math.max(-1, Math.min(1, (rpm - 1800) / 800)) / 0.8;
        const pedal = Math.max(0, Math.min(0.8, this.pedal - pace * dt));
        return { ...c, throttle: this.phase === "drive" ? c.throttle : hold, clutch: this.phase === "drive" ? 0 : pedal, gear: 1 };
      }
      case "drive": {
        const g = typeof this.lever === "number" ? this.lever : 1;
        if (g < RATIOS.length && this.engine.omega >= SHIFTS[g - 1]!) {
          this.phase = "clutch-in";
          this.timer = 0;
        }
        return { ...c, clutch: 0, gear: null };
      }
      case "clutch-in": {
        // Clutch down and lift off; then the next gear.
        if (this.timer >= 0.12) {
          this.phase = "clutch-out";
          this.timer = 0;
          const g = typeof this.lever === "number" ? this.lever : 1;
          return { ...c, throttle: 0, clutch: 1, gear: Math.min(RATIOS.length, g + 1) };
        }
        return { ...c, throttle: 0, clutch: Math.min(1, this.timer / 0.08), gear: null };
      }
      case "clutch-out": {
        const t = Math.min(1, this.timer / 0.25);
        if (t >= 1) this.phase = "drive";
        return { ...c, throttle: c.throttle * t, clutch: 1 - t, gear: null };
      }
    }
  }

  /** Keys: C clutch, 1–6 and N the lever, K the starter. */
  keys(c: Controls, keys: ReadonlySet<string>): Controls {
    if (keys.has("KeyK")) this.engine.start();
    let gear: number | "N" | null = null;
    for (let g = 1; g <= RATIOS.length; g++) if (keys.has(`Digit${g}`)) gear = g;
    if (keys.has("KeyN") || keys.has("Digit0")) gear = "N";
    return { ...c, clutch: keys.has("KeyC") || keys.has("ShiftLeft") ? 1 : 0, gear };
  }
}

export function make(): Drivetrain {
  return new Manual();
}
