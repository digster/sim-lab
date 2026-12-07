// Threshold braking: a fixed brake pressure, set just short of locking the
// wheels, as a driver trained to brake without ABS squeezes the pedal to a
// point and holds it there. Set right for a dry road, it stops close to the
// best the tyres allow; but the point is right for one road only. On a wet
// or icy one the same pressure locks the wheels, and on a better road it
// leaves grip unused. The pressure goes to all four brakes in the master
// cylinder's balance, as the pedal's would.

import type { Params, Wheel } from "../shared/fourwheel.ts";
import { BrakeSystem, type Sensed } from "../shared/brakes.ts";
import { TYRE } from "../shared/tyre.ts";

export class Threshold extends BrakeSystem {
  /** The pressure held, as a share of full. */
  readonly share: number;
  private stopped = 0;

  constructor(share: number) {
    super();
    this.share = share;
  }

  protected control(_dt: number, sensed: Sensed[], wheels: Wheel[], speed: number): number[] {
    this.stopped = wheels.filter((w) => w.omega * TYRE.radius < 0.1 * Math.max(speed, 0.5) && speed > 1).length;
    return sensed.map((s) => Math.min(s.demand, this.share * s.full));
  }

  status(): string {
    const held = `${Math.round(this.share * 100)}% of full pressure`;
    if (this.pedal <= 0) return `threshold: holds ${held}`;
    return this.stopped > 0 ? `threshold: ${held}, ${this.stopped} wheel${this.stopped > 1 ? "s" : ""} locked` : `threshold: ${held}, rolling`;
  }
}

export function make(params: Params = {}): Threshold {
  return new Threshold(typeof params.pressure === "number" ? params.pressure / 100 : 0.68);
}
