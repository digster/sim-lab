// Holding a weight up with a magnet, with nothing under it.
//
// An electromagnet pulls iron with F = C (i / g)², i its current and g the
// gap. At one gap the pull equals the weight, but a hair closer it pulls
// harder and a hair further weaker, so left alone the thing falls or sticks
// (Earnshaw proved in 1842 that no arrangement of steady magnets can do
// better). So the gap is measured thousands of times a second and the
// current changed to match:
//
//   i = i₀ + P (g − g₀) + D dg/dt + I ∫(g − g₀).
//
// Close to the balance point this is a linear system, and Routh's test says
// exactly which P and D hold: with the magnet's current lagging by τ,
//   P > i₀ / g₀   and   D > τ P.

import { gaussian } from "../shared/kit.ts";

export const G = 9.81;
export interface Rig {
  mass: number;
  /** The gap wanted (m), and the magnet's constant C (N m²/A²). */
  gap: number;
  constant: number;
  /** How late the current follows (s), how often the gap is read (s), and how badly (m). */
  lag: number;
  sample: number;
  noise: number;
  most: number;
}
export interface Gains {
  p: number;
  d: number;
  i: number;
}
/** The current that holds the weight at the wanted gap. */
export const hover = (r: Rig): number => r.gap * Math.sqrt((r.mass * G) / r.constant);
/** The least P that beats the magnet's own pull, and the least D for a given P. */
export const least = (r: Rig, p: number): { p: number; d: number } => ({ p: hover(r) / r.gap, d: r.lag * p });

export class Levitator {
  readonly rig: Rig;
  gap: number;
  /** Speed of falling (the gap's growth, m/s). */
  speed = 0;
  current: number;
  time = 0;
  /** Stuck to the magnet, or on the floor. */
  state: "up" | "stuck" | "fallen" = "up";
  wanted: number;
  private sum = 0;
  private read: number;
  private slope = 0;
  private due = 0;
  private rand: () => number;
  /** How far down the track (or the magnet) is from its usual place, for a guideway with bumps. */
  track = 0;
  private trackSpeed = 0;
  readonly floor: number;

  constructor(rig: Rig, rand: () => number) {
    this.rig = rig;
    this.rand = rand;
    this.gap = rig.gap * 1.25;
    this.current = hover(rig);
    this.wanted = this.current;
    this.read = this.gap;
    this.floor = rig.gap * 4;
  }

  /** `push` is an outside force on the weight (N, downwards); `track` where the magnet's face (or the rail) has moved to. */
  step(gains: Gains, on: boolean, push: number, track: number, dt: number): void {
    const r = this.rig;
    this.trackSpeed = (track - this.track) / dt;
    this.track = track;
    this.due -= dt;
    if (this.due <= 0) {
      this.due += r.sample;
      const seen = this.gap + r.noise * gaussian(this.rand);
      // The slope of noisy readings is noisier still: smoothed over a few of them.
      const smooth = Math.min(1, r.sample / 0.0012);
      this.slope += ((seen - this.read) / r.sample - this.slope) * smooth;
      this.read = seen;
      const e = seen - r.gap;
      if (this.state === "up") this.sum = Math.max(-0.05, Math.min(0.05, this.sum + e * r.sample));
      this.wanted = on ? hover(r) + gains.p * e + gains.d * this.slope + gains.i * this.sum : hover(r);
      this.wanted = Math.max(0, Math.min(r.most, this.wanted));
    }
    this.current += (this.wanted - this.current) * (1 - Math.exp(-dt / r.lag));
    const pull = r.constant * (this.current / Math.max(this.gap, r.gap * 0.05)) ** 2;
    this.speed += (G + (push - pull) / r.mass) * dt;
    this.gap += (this.speed - this.trackSpeed) * dt;
    this.state = "up";
    if (this.gap <= r.gap * 0.06) {
      this.gap = r.gap * 0.06;
      this.speed = Math.max(this.speed, this.trackSpeed);
      this.state = "stuck";
    }
    if (this.gap >= this.floor) {
      this.gap = this.floor;
      this.speed = Math.min(this.speed, 0);
      this.state = "fallen";
    }
    this.time += dt;
  }
}
