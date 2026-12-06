// A slip controller, as a brake-by-wire system could be: each brake on its
// own, holding its wheel at the slip where the tyre grips most. It is
// allowed what a production ABS is not: the car's true speed (as an
// optical sensor or a good estimator gives) and the road's peak slip (as
// though the road had been identified). So it is a bound on what brake
// control can do, the thing a rule-based ABS approximates with its cycles.
//
// For each wheel, slip κ = (v − ωR) / v against a target κ* = share × the
// slip of peak grip; the brake torque is a proportional-integral law,
// T = I − kp (κ − κ*) Tfull, dI/dt = −ki (κ − κ*) Tfull, kept between zero
// and what the pedal asks. Below 7 km/h slip means little, and the pedal
// goes straight through.

import type { Params, Wheel } from "../shared/fourwheel.ts";
import { BrakeSystem, type Sensed } from "../shared/brakes.ts";
import { peakSlip } from "../shared/tyre.ts";

const KP = 4;
const KI = 40;

export class SlipControl extends BrakeSystem {
  /** The target slip as a share of the slip of peak grip. */
  readonly share: number;
  private integral = [0, 0, 0, 0];
  private slips = [0, 0, 0, 0];

  constructor(share: number) {
    super();
    this.share = share;
  }

  override reset(speed: number): void {
    super.reset(speed);
    this.integral = [0, 0, 0, 0];
  }

  protected control(dt: number, sensed: Sensed[], wheels: Wheel[]): number[] {
    return sensed.map((s, i) => {
      const w = wheels[i]!;
      const v = w.ground;
      if (this.pedal <= 0 || v < 2) {
        this.integral[i] = s.demand;
        return s.demand;
      }
      const slip = (v - s.rim) / v;
      this.slips[i] = slip;
      const error = slip - this.share * peakSlip(w.surface);
      this.integral[i] = Math.max(0, Math.min(s.demand, this.integral[i]! - KI * error * s.full * dt));
      return this.integral[i]! - KP * error * s.full;
    });
  }

  status(): string {
    if (this.pedal <= 0) return "slip control: ready";
    return `slip control: wheels at ${this.slips.map((s) => `${Math.round(s * 100)}%`).join(" / ")} slip`;
  }
}

export function make(params: Params = {}): SlipControl {
  return new SlipControl(typeof params.target === "number" ? params.target / 100 : 0.9);
}
