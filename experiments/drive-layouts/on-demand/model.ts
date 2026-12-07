// All-wheel drive on demand, as most crossovers and many hatchbacks have it:
// front-wheel drive, with a clutch pack in the propeller shaft to the rear
// axle (a Haldex coupling, in its first, reactive form). While the front and
// rear axles turn at the same speed the clutch is open and the car is
// front-driven. When the front wheels spin faster than the rear, a pump
// driven by that difference presses the clutch, and it passes torque to the
// rear axle: the more the front slips, the more goes back, up to a limit.
//
// The catch is in "when the front wheels spin": it acts only after they
// have, and the pressure takes a moment to build. So the car pulls away
// front-driven, its front wheels flare, and then the rear joins in. In a
// corner, the first moment of power is front drive's.
//
// The clutch's capacity follows gain × |ωf − ωr| (its pump), lagged by the
// reaction time and capped, and it opens under braking (as real couplings
// do, so the ABS can treat the wheels apart); the shared clutch solver
// (`couple` in ../shared/powertrain.ts) decides whether it slips or holds the
// axles together, and so the torque Tc it passes. The front axle gets
// T − Tc, the rear Tc.

import type { Params, Wheel } from "../shared/fourwheel.ts";
import { caseSpeed, front, Layout, openAxle, rear, spinning, WHEEL_INERTIA } from "../shared/layout.ts";
import { couple } from "../shared/powertrain.ts";

export class OnDemand extends Layout {
  readonly driven = [true, true, true, true];
  /** The pump: clutch capacity (N m) per rad/s of difference between the axles. */
  readonly gain: number;
  /** How long the pressure takes to build (s), and the most the clutch passes (N m). */
  readonly reaction: number;
  readonly most: number;
  /** The clutch's capacity and the torque it passed to the rear last step (N m). */
  capacity = 0;
  clutch = 0;
  private words = "";

  constructor(traction: boolean, gain: number, reaction: number, most: number) {
    super(traction);
    this.gain = gain;
    this.reaction = reaction;
    this.most = most;
  }

  override reset(speed: number): void {
    super.reset(speed);
    this.capacity = 0;
    this.clutch = 0;
  }

  protected caseSpeed(wheels: Wheel[]): number {
    return caseSpeed(front(wheels));
  }

  protected drive(dt: number, torque: number, wheels: Wheel[]): void {
    const f = front(wheels);
    const r = rear(wheels);
    const slip = caseSpeed(f) - caseSpeed(r);
    const braking = wheels.some((w) => w.brake > 0);
    const wanted = braking ? 0 : Math.min(this.most, this.gain * Math.abs(slip));
    this.capacity = braking ? 0 : this.capacity + (wanted - this.capacity) * Math.min(1, dt / this.reaction);
    // Each axle, seen at its differential's case: two wheels' inertia, the
    // drive and both road torques. Held together, the clutch passes what
    // keeps both axles accelerating alike; slipping, its capacity.
    const res = couple(
      dt,
      { omega: caseSpeed(f), inertia: 2 * WHEEL_INERTIA, torque: torque + f[0].road + f[1].road },
      { omega: caseSpeed(r), inertia: 2 * WHEEL_INERTIA, torque: r[0].road + r[1].road },
      [{ capacity: this.capacity, ratio: 1 }],
    );
    this.clutch = res.torques[0] ?? 0;
    openAxle(dt, torque - this.clutch, f);
    openAxle(dt, this.clutch, r);
    this.words = spinning(wheels);
  }

  status(): string {
    const rearwards = Math.round(this.clutch);
    const clutch = rearwards > 20 ? `the clutch sends ${rearwards} N m to the rear` : "the clutch is open: front drive";
    return this.words ? `on demand: ${this.words}; ${clutch}` : `on demand: ${clutch}`;
  }
}

export function make(params: Params = {}): OnDemand {
  const reaction = typeof params.reaction === "number" ? params.reaction : 0.3;
  const most = typeof params.most === "number" ? params.most : 1500;
  return new OnDemand(params.traction !== false, 600, reaction, most);
}
