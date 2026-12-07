// Rule-based ABS, as production systems have worked since the late 1970s.
// It knows what the wheel-speed sensors say (each wheel's speed and how
// fast it changes) and what a longitudinal accelerometer says (cars with
// stability control carry one). From them it estimates the car's speed:
// the fastest wheel, but falling no faster than the accelerometer says the
// car is slowing, since when every wheel slips (on ice) the fastest wheel
// is slower than the car. Then it works each brake through a cycle of a
// few phases, from each wheel's slip against that estimate and its
// deceleration against the car's:
//
//   build   the pressure rises at full rate
//   hold    the wheel slows 0.6 g faster than the car (it is heading for a
//           lock): hold the pressure; if it settles to slowing with the
//           car, build again slowly
//   dump    if its slip passes the threshold, let pressure go until the
//           wheel spins back up
//   rehold  hold while it spins back up (dump again if it slows instead)
//   slow    then build again, slowly, towards the lock point it just found
//
// so the wheel circles round the peak of the tyre's grip several times a
// second. The rear brakes share one pressure, the lower of their two
// (select-low), which keeps the rear stable on a road that grips
// differently on each side; the front brakes work apart, but the one on
// the grippier side may exceed the other only by an allowance that grows
// over about a second (yaw-moment build-up delay), so the car turns slowly
// enough for the driver to steer against it. Below 9 km/h it lets the
// pedal through.

import type { Params } from "../shared/fourwheel.ts";
import { G } from "../shared/car.ts";
import { BrakeSystem, BUILD, FULL, type Sensed } from "../shared/brakes.ts";

type Phase = "build" | "hold" | "dump" | "rehold" | "slow";

/**
 * How much faster than the car a wheel may slow before a lock is coming,
 * and before it counts as slowing with the car again (m/s² at the rim).
 */
const AHEAD = 0.6 * G;
const WITH = 0.2 * G;
/** How fast the front brakes' difference may grow (shares of full per second). */
const YAW_DELAY = 0.8;
/** A wheel spinning back up after a release (m/s² at the rim). */
const SPIN_UP = 0.5 * G;

export class Abs extends BrakeSystem {
  /** The slip past which it lets pressure go. */
  readonly threshold: number;
  phases: Phase[] = ["build", "build", "build", "build"];
  /** The estimated speed of the car (m/s) and its rate of change (m/s², smoothed over 50 ms). */
  reference = 0;
  referenceAccel = 0;
  /** Releases so far (dumps), for the status line. */
  dumps = 0;
  /** How much more the grippier front brake may have than the other (N m), growing while braking. */
  private allowance = 0;

  constructor(threshold: number) {
    super();
    this.threshold = threshold;
  }

  override reset(speed: number): void {
    super.reset(speed);
    this.phases = ["build", "build", "build", "build"];
    this.reference = speed;
    this.referenceAccel = 0;
    this.dumps = 0;
  }

  protected control(dt: number, sensed: Sensed[]): number[] {
    const fastest = Math.max(...sensed.map((s) => s.rim));
    // The estimate follows the fastest wheel, but while braking falls no
    // faster than the accelerometer says the car is slowing (with a
    // margin): when every wheel slips, as on ice, the fastest wheel is
    // slower than the car.
    const before = this.reference;
    const fall = Math.max(0.05 * G, -1.05 * this.accelerometer + 0.02 * G);
    this.reference = this.pedal > 0 ? Math.max(fastest, this.reference - fall * dt) : fastest;
    this.referenceAccel += ((this.reference - before) / dt - this.referenceAccel) * Math.min(1, dt / 0.05);
    if (this.pedal <= 0 || this.reference < 2.5) {
      this.phases = ["build", "build", "build", "build"];
      this.allowance = 0;
      return sensed.map((s) => s.demand);
    }
    const targets = sensed.map((s, i) => {
      const slip = (this.reference - s.rim) / Math.max(this.reference, 1);
      // The wheel's deceleration beyond the car's (negative: slowing faster).
      const excess = s.rimAccel - this.referenceAccel;
      const p = this.pressure[i]!;
      let phase = this.phases[i]!;
      switch (phase) {
        case "build":
        case "slow":
          if (excess < -AHEAD && slip > this.threshold / 3) phase = "hold";
          break;
        case "hold":
          if (slip > this.threshold) {
            phase = "dump";
            this.dumps++;
          } else if (excess > -WITH) phase = "slow";
          break;
        case "dump":
          // Until the wheel spins back up (a locked wheel does not slow
          // any more, but it is not recovering either).
          if (s.rimAccel > SPIN_UP) phase = "rehold";
          break;
        case "rehold":
          // Back at the car's speed: a released wheel spins up while the
          // road turns it faster, and stops gaining once it has caught up.
          if (slip < this.threshold / 2) phase = "slow";
          else if (slip > this.threshold && s.rimAccel < 0) {
            phase = "dump";
            this.dumps++;
          }
          break;
      }
      this.phases[i] = phase;
      switch (phase) {
        case "build":
          return s.demand;
        case "slow":
          return p + 0.25 * BUILD * s.full * dt;
        case "dump":
          return 0;
        default:
          return p;
      }
    });
    // The front wheels: the one on the grippier side may brake only
    // slowly more than the other (yaw-moment build-up delay), so that on a
    // road that grips differently on each side the car turns slowly enough
    // for the driver to steer against it.
    this.allowance += YAW_DELAY * FULL[0]! * dt;
    const low = Math.min(this.pressure[0]!, this.pressure[1]!);
    targets[0] = Math.min(targets[0]!, low + this.allowance);
    targets[1] = Math.min(targets[1]!, low + this.allowance);
    // Select-low at the rear.
    const rear = Math.min(targets[2]!, targets[3]!);
    targets[2] = rear;
    targets[3] = rear;
    return targets;
  }

  status(): string {
    if (this.pedal <= 0) return "ABS: ready";
    if (this.reference < 2.5) return "ABS: off below 9 km/h";
    return `ABS: front ${this.phases[0]} / ${this.phases[1]}, rear ${this.phases[2]} / ${this.phases[3]}; ${this.dumps} releases`;
  }
}

export function make(params: Params = {}): Abs {
  return new Abs(typeof params.threshold === "number" ? params.threshold / 100 : 0.2);
}
