// The minimum-lap-time line: the line optimised against the lap time
// itself, as the speed-profile solver (../shared/profile.ts) gives it, so
// everything the solver knows counts: the engine's limited power (a slow
// corner's exit matters more, as it sets the speed all down the next
// straight), the drag, and the downforce (fast corners grip harder).
//
// It starts from the minimum-curvature line and improves it by a pattern
// search over changes to the line given at knots every 6 stations (about
// 18 m), blended smoothly between them (a lap time is a bumpy function of
// 300 separate offsets, and the line is clamped at the track's edges,
// which defeats a gradient's step): each knot in turn is tried a step
// either way across the track, kept if the lap is quicker; when a whole
// round finds nothing the step halves, from 1 m down to 1 cm. The
// result usually brakes later and turns in later, apexes later in slow
// corners to straighten the exit, and stays close to minimum curvature in
// fast ones.

import { clamp, type Finder } from "../shared/finder.ts";
import { type CarModel, profile } from "../shared/profile.ts";
import { linePoints, type Stations } from "../shared/track.ts";
import { MinimumCurvature } from "../shared/curvature.ts";

export class MinimumLapTime implements Finder {
  alpha: number[] = [];
  private st: Stations | null = null;
  private car: CarModel | null = null;
  private start = new MinimumCurvature();
  private started = false;
  private time = Number.POSITIVE_INFINITY;
  private first = Number.POSITIVE_INFINITY;
  private rate = 1;
  private steps = 0;
  private done = false;

  reset(st: Stations, car: CarModel): void {
    this.st = st;
    this.car = car;
    this.start.reset(st);
    this.started = false;
    this.alpha = new Array(st.count).fill(0);
    this.rate = 1;
    this.steps = 0;
    this.done = false;
  }

  private lap(alpha: number[]): number {
    return profile(linePoints(this.st!, alpha), this.car!).time;
  }

  /** The line with a change given at the knots, blended between them (a cosine) and clamped to the track. */
  private bent(change: number[]): number[] {
    const st = this.st!;
    const n = st.count;
    const k = change.length;
    return this.alpha.map((a, i) => {
      const f = (i / n) * k;
      const j = Math.floor(f);
      const t = (1 - Math.cos(Math.PI * (f - j))) / 2;
      return clamp(a + change[j % k]! * (1 - t) + change[(j + 1) % k]! * t, st.room);
    });
  }

  /** One round over the knots at the current step; false once the step is down to 1 cm. */
  private descend(): boolean {
    const st = this.st!;
    const knots = Math.max(8, Math.round(st.count / 6));
    const nudge = new Array<number>(knots).fill(0);
    let found = false;
    for (let j = 0; j < knots; j++) {
      for (const sign of [1, -1]) {
        nudge[j] = sign * this.rate;
        const next = this.bent(nudge);
        nudge[j] = 0;
        const t = this.lap(next);
        if (t < this.time - 1e-5) {
          this.alpha = next;
          this.time = t;
          found = true;
          break;
        }
      }
    }
    if (!found) this.rate /= 2;
    return this.rate >= 0.01;
  }

  iterate(ms: number): boolean {
    const until = performance.now() + ms;
    if (!this.started) {
      // Its own start: the minimum-curvature line to 0.1 mm (the first step of that solve).
      this.start.iterate(ms);
      this.alpha = this.start.alpha.slice();
      this.time = this.lap(this.alpha);
      this.first = this.time;
      this.started = true;
    }
    while (!this.done && performance.now() < until) {
      this.steps++;
      if (!this.descend() || this.steps > 400) this.done = true;
    }
    return this.done;
  }

  note(): string {
    if (!this.started) return "finding the minimum-curvature line to start from";
    return `${this.done ? "done" : "searching"}: ${this.steps} rounds, ${(this.first - this.time).toFixed(2)} s off the minimum-curvature lap`;
  }
}

export function make(): MinimumLapTime {
  return new MinimumLapTime();
}
