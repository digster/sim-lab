// What a Racing Line algorithm is to the sketch: something that finds a
// line's offsets across the track, all at once or a little each frame.

import type { CarModel } from "./profile.ts";
import type { Stations } from "./track.ts";

export interface Finder {
  /** The offsets (m, + left of the centre line) so far. */
  alpha: number[];
  /** Starts again on a track (with a car, for those that need one). */
  reset(st: Stations, car: CarModel): void;
  /** Works for about `ms` milliseconds; true once it has finished. */
  iterate(ms: number): boolean;
  /** A line about what it did, for the panel. */
  note(): string;
}

/** Clamps an offset to the track's room. */
export function clamp(a: number, room: number): number {
  return Math.max(-room, Math.min(room, a));
}
