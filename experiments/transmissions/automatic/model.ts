// A torque-converter automatic: six planetary ratios (4.17 to 0.69, a 3.15
// final drive) behind a torque converter with a lock-up clutch.
//
// The torque converter joins the engine to the gearbox by oil, not
// friction: the engine's pump flings oil at the turbine, and the stator
// between them turns it back so that, while the turbine is slower, the
// torque is multiplied (twice at stall). At rest in Drive the engine idles
// against the converter and the car creeps; floor it from rest and the
// engine flares to the converter's stall speed while the multiplied torque
// pulls away. The slip costs fuel at a cruise, so above 50 km/h in third or
// higher a lock-up clutch joins pump and turbine.
//
// Gears change clutch to clutch, without a break in drive: inside the
// planetary gearbox, one clutch (the off-going) lets go while another (the
// on-coming) takes hold. First the on-coming clutch takes over the torque as
// the off-going one releases (the torque phase; hold both too hard and they
// fight, pulling the car back); then it slips the turbine down to its new
// speed (the inertia phase). The gearbox changes up at 1800 rpm plus 4600
// rpm times the throttle and down at 1100 plus 1800 times it, and the
// converter unlocks during changes.

import { converter, couple, Engine, RPM } from "../shared/powertrain.ts";
import { TYRE } from "../shared/tyre.ts";
import { brakeWheels, type Controls, type Device, type Drivetrain, force, REAR_WHEELS } from "../shared/vehicle.ts";

export const RATIOS = [4.17, 2.34, 1.52, 1.14, 0.87, 0.69];
export const FINAL = 3.15;
export const EFFICIENCY = 0.93;
/** Turbine and gearbox input inertia (kg m²), and the lock-up clutch's capacity (N m). */
const TURBINE = 0.05;
const LOCKUP = 600;
/** How long a change takes (s). */
export const SHIFT_TIME = 0.5;

export class Automatic implements Drivetrain {
  engine = new Engine();
  wheels = 0;
  wheelTorque = 0;
  heat = 0;
  gearIndex = 0;
  /** The gear being changed from (index), and how far through the change (s), or null. */
  private from: number | null = null;
  private shiftTime = 0;
  private turbine = 0;
  private lockup = 0;
  private pump = 0;
  private turbineTorque = 0;
  private gearboxTorque = 0;
  private locked = false;
  /** Seconds before the schedule may change gear again. */
  private settle = 0;
  /** The turbine torque the gearbox carried as a change began (N m), and the lock-up clutch's torque (N m). */
  private carried = 0;
  private lockTorque = 0;

  reset(speed: number): void {
    this.engine = new Engine();
    this.wheels = speed / TYRE.radius;
    this.gearIndex = 0;
    this.from = null;
    this.turbine = this.wheels * RATIOS[0]! * FINAL;
    this.lockup = 0;
    this.heat = 0;
  }

  private overall(i: number): number {
    return RATIOS[i]! * FINAL;
  }

  step(dt: number, c: Controls, roadTorque: number, brake: number): void {
    this.decide(c, dt);
    // During a change's inertia phase the engine's torque is cut (ignition
    // retarded), so the turbine's spinning energy does the synchronising.
    const inertiaPhase = this.from !== null && this.shiftTime >= 0.3 * SHIFT_TIME;
    const te = this.engine.torque(inertiaPhase ? c.throttle * 0.1 : c.throttle, dt);
    const r = this.overall(this.gearIndex);
    const loss = (1 - EFFICIENCY) * Math.abs(this.gearboxTorque) * Math.sign(this.wheels);
    if (this.from === null) {
      // In gear: turbine and wheels turn together; engine to them through
      // the converter's oil, and the lock-up clutch when it is on.
      this.turbine = this.wheels * r;
      const tc = converter(this.engine.omega, this.turbine);
      this.pump = tc.pumpTorque;
      this.turbineTorque = tc.turbineTorque;
      const res = couple(
        dt,
        { omega: this.engine.omega, inertia: this.engine.inertia, torque: te - tc.pumpTorque },
        { omega: this.wheels, inertia: REAR_WHEELS + TURBINE * r * r, torque: roadTorque + tc.turbineTorque * r - loss },
        [{ capacity: this.lockup, ratio: r }],
      );
      this.engine.omega = res.driving;
      this.wheels = res.driven;
      this.heat += res.heat;
      this.locked = res.locked === 0;
      this.lockTorque = res.torques[0] ?? 0;
      this.gearboxTorque = (tc.turbineTorque + this.lockTorque) * r;
      if (brake > 0) {
        this.wheels = brakeWheels(this.wheels, brake, REAR_WHEELS + TURBINE * r * r + (this.locked ? this.engine.inertia * r * r : 0), dt);
        if (this.locked) this.engine.omega = this.wheels * r;
      }
      this.turbine = this.wheels * r;
    } else {
      // Changing gear: converter unlocked; the turbine hands over from the
      // off-going clutch's ratio to the on-coming one's.
      this.shiftTime += dt;
      const tc = converter(this.engine.omega, this.turbine);
      this.pump = tc.pumpTorque;
      this.turbineTorque = tc.turbineTorque;
      this.engine.omega += (dt * (te - tc.pumpTorque)) / this.engine.inertia;
      // The on-coming clutch's pressure rises to a little more than the
      // turbine's torque (as the gearbox's valves meter it), and the
      // off-going one lets go as the on-coming one takes over, so they do
      // not fight; once the on-coming one has slipped the turbine to its new
      // speed, it clamps fully.
      const t = this.shiftTime;
      this.carried = t < 0.3 * SHIFT_TIME ? Math.max(this.carried, Math.abs(tc.turbineTorque)) : this.carried;
      const carry = this.carried + 30;
      const on = Math.min(1, t / (0.3 * SHIFT_TIME)) * carry;
      const off = Math.max(0, 1.3 * Math.abs(tc.turbineTorque) - on) * (t < 0.3 * SHIFT_TIME ? 1 : 0);
      const res = couple(
        dt,
        { omega: this.turbine, inertia: TURBINE, torque: tc.turbineTorque },
        { omega: this.wheels, inertia: REAR_WHEELS, torque: roadTorque - loss },
        [
          { capacity: off, ratio: this.overall(this.from) },
          { capacity: on, ratio: r },
        ],
      );
      this.turbine = res.driving;
      this.wheels = res.driven;
      this.heat += res.heat;
      this.gearboxTorque = (res.torques[0] ?? 0) * this.overall(this.from) + (res.torques[1] ?? 0) * r;
      if (brake > 0) this.wheels = brakeWheels(this.wheels, brake, REAR_WHEELS, dt);
      if (res.locked === 1 && t >= 0.3 * SHIFT_TIME) this.from = null;
      else if (t >= 3 * SHIFT_TIME) this.from = null;
    }
    this.engine.check();
    if (this.engine.stalled) this.engine.start();
    this.wheelTorque = this.gearboxTorque * EFFICIENCY;
  }

  /** The shift schedule, and the lock-up clutch. */
  private decide(c: Controls, dt: number): void {
    // The shift schedule reads the turbine's speed, and the engine's near the
    // limiter (the converter's slip can hold the turbine below the change
    // point while the engine sits on the limiter). It waits 0.8 s after each
    // change, so it does not hunt.
    this.settle -= dt;
    const turbineRpm = this.wheels * this.overall(this.gearIndex) * RPM;
    if (this.from === null && this.settle <= 0) {
      const up = 1800 + 4600 * c.throttle;
      const down = 1100 + 1800 * c.throttle;
      const limited = this.engine.omega * RPM > 6500 && turbineRpm > up - 1500;
      if (this.gearIndex < RATIOS.length - 1 && (turbineRpm > up || limited)) this.change(this.gearIndex + 1);
      else if (this.gearIndex > 0 && turbineRpm < down) {
        // Down only if the lower gear does not over-rev.
        if (this.wheels * this.overall(this.gearIndex - 1) * RPM < 6200) this.change(this.gearIndex - 1);
      }
    }
    const wantLock = this.from === null && this.gearIndex >= 2 && this.wheels * TYRE.radius > 50 / 3.6;
    this.lockup = wantLock ? Math.min(LOCKUP, this.lockup + (LOCKUP * dt) / 0.6) : 0;
  }

  private change(to: number): void {
    this.carried = 0;
    this.from = this.gearIndex;
    this.gearIndex = to;
    this.shiftTime = 0;
    this.lockup = 0;
    this.settle = SHIFT_TIME + 0.8;
  }

  gear(): string {
    return `D${this.gearIndex + 1}`;
  }

  engineSpeed(): number {
    return this.engine.omega;
  }

  status(): string {
    if (this.from !== null) return `changing ${this.from + 1} → ${this.gearIndex + 1}`;
    if (this.lockup > 0 && this.locked) return "converter locked up";
    const sr = this.turbine / Math.max(this.engine.omega, 1);
    return sr < 0.85 ? `converter multiplying torque ×${converter(this.engine.omega, this.turbine).ratio.toFixed(2)}` : "converter coupling";
  }

  devices(): Device[] {
    return [
      { name: "Engine", speed: this.engine.omega, torque: this.pump + (this.from === null ? this.lockTorque : 0), state: "rigid", note: "" },
      {
        name: "Converter",
        speed: this.turbine,
        torque: this.turbineTorque + (this.from === null ? this.lockTorque : 0),
        state: this.locked && this.lockup > 0 ? "locked" : "fluid",
        note: this.locked && this.lockup > 0 ? "locked up" : `×${converter(this.engine.omega, this.turbine).ratio.toFixed(2)}`,
      },
      { name: "Gearbox", speed: this.wheels * FINAL, torque: this.gearboxTorque / FINAL, state: this.from === null ? "rigid" : "slipping", note: `${this.gear()} ×${RATIOS[this.gearIndex]}` },
      { name: "Final drive", speed: this.wheels, torque: this.wheelTorque, state: "rigid", note: `×${FINAL}` },
    ];
  }

  curves(): { label: string; points: [number, number][] }[] {
    // Full throttle, steady: for each road speed, the engine speed where the
    // engine's torque is what the converter's pump absorbs.
    return RATIOS.map((ratio, i) => {
      const overall = ratio * FINAL;
      const points: [number, number][] = [];
      for (let v = 0.5; v < 75; v += 0.5) {
        const turbine = (v / TYRE.radius) * overall;
        if (turbine * RPM > 6800) break;
        let lo = turbine;
        let hi = 7000 / RPM;
        for (let k = 0; k < 50; k++) {
          const mid = (lo + hi) / 2;
          if (Engine.full(mid) - Engine.friction(mid) > converter(mid, turbine).pumpTorque) lo = mid;
          else hi = mid;
        }
        const tc = converter(lo, turbine);
        points.push([v, force(tc.turbineTorque * overall * EFFICIENCY)]);
      }
      return { label: `D${i + 1}`, points };
    });
  }
}

export function make(): Drivetrain {
  return new Automatic();
}
