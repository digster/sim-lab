// The centre line: the line every driver learns not to drive. Down the
// middle of the track, it turns every corner on the track's own radius and
// uses none of its width: the baseline the others are measured from.

import { type Finder } from "../shared/finder.ts";
import type { Stations } from "../shared/track.ts";

export class Centreline implements Finder {
  alpha: number[] = [];

  reset(st: Stations): void {
    this.alpha = new Array(st.count).fill(0);
  }

  iterate(): boolean {
    return true;
  }

  note(): string {
    return "down the middle";
  }
}

export function make(): Centreline {
  return new Centreline();
}
