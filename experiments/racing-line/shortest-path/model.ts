// The shortest path: the line of least length that stays on the track, as
// a string pulled taut between the edges. Each point lies on its station's
// normal; the shortest way from its neighbour behind to its neighbour
// ahead through that normal is where the straight between them crosses it.
// Moving each point there in turn (and back inside the edges), over and
// over, pulls the whole line taut: it touches the inside of every bend and
// runs straight between them. Short, but the bends are as tight as the
// track allows, so it is slow through them.

import { clamp, type Finder } from "../shared/finder.ts";
import { linePoints, lineLength, type Stations } from "../shared/track.ts";

export class ShortestPath implements Finder {
  alpha: number[] = [];
  private st: Stations | null = null;
  private sweeps = 0;
  private done = false;

  reset(st: Stations): void {
    this.st = st;
    this.alpha = new Array(st.count).fill(0);
    this.sweeps = 0;
    this.done = false;
  }

  /** One sweep; returns the largest change (m). */
  private sweep(): number {
    const st = this.st!;
    const n = st.count;
    const p = linePoints(st, this.alpha);
    let most = 0;
    for (let i = 0; i < n; i++) {
      const a = p[(i - 1 + n) % n]!;
      const b = p[(i + 1) % n]!;
      const c = st.centre[i]!;
      const m = st.normal[i]!;
      // a + s (b − a) = c + t m: solve for t by crossing with (b − a).
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const den = m[0] * dy - m[1] * dx;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((a[0] - c[0]) * dy - (a[1] - c[1]) * dx) / den;
      const next = clamp(t, st.room);
      most = Math.max(most, Math.abs(next - this.alpha[i]!));
      this.alpha[i] = next;
      p[i] = [c[0] + m[0] * next, c[1] + m[1] * next];
    }
    return most;
  }

  iterate(ms: number): boolean {
    const until = performance.now() + ms;
    while (!this.done && performance.now() < until) {
      for (let k = 0; k < 20; k++) {
        this.sweeps++;
        if (this.sweep() < 1e-7 || this.sweeps > 200000) {
          this.done = true;
          break;
        }
      }
    }
    return this.done;
  }

  note(): string {
    const length = this.st ? lineLength(linePoints(this.st, this.alpha)) : 0;
    return `${this.done ? "taut" : "pulling"} after ${this.sweeps} sweeps: ${length.toFixed(1)} m`;
  }
}

export function make(): ShortestPath {
  return new ShortestPath();
}
