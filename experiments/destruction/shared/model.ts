// What a way of breaking the panel gives the sketch.

import type { Ball } from "./pieces.ts";
import type { Soup } from "./paint.ts";
import type { Tie } from "./steel.ts";

export interface Model {
  readonly ball: Ball;
  /** The physics step (s). */
  readonly dt: number;
  step(): void;
  /** Adds the panel's triangles; `strain` colours by how near each part is to cracking. */
  paint(out: Soup, strain: boolean): void;
  /** Loose pieces, and the area of new crack (m²). */
  loose(): number;
  cracked(): number;
  /** Lines for the panel. */
  notes(): [string, string][];
  readonly steel?: Tie[];
}

/** Puts the ball in front of the panel, flying at the point aimed at. */
export function fire(ball: Ball, speed: number, at: [number, number, number], gap: number): void {
  ball.x = [at[0], at[1], at[2] + ball.radius + gap];
  ball.v = [0, 0, -speed];
  ball.w = [0, 0, 0];
  ball.turn();
}
