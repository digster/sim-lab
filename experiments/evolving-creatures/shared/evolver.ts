// What a way of evolving gives the sketch.

import type { Genome, Task } from "./body.ts";
import type { Params, Ui } from "./kit.ts";

export interface Evolver {
  readonly task: Task;
  /** One more trial (or generation's end). */
  work(): void;
  /** The best so far, and its score. */
  readonly best: Genome;
  readonly bestScore: number;
  readonly trials: number;
  readonly generation: number;
  /** Scores by generation, for the chart. */
  readonly history: { at: number[]; best: number[]; middle: number[] };
  /** What the second line on the chart is. */
  readonly second: string;
  /** This algorithm's own picture of its search, in a box (CSS pixels). */
  paint(ui: Ui, x: number, y: number, w: number, h: number): void;
  /** A click in that box: a creature to watch, if there is one there. */
  pick?(x: number, y: number, w: number, h: number): { genome: Genome; name: string } | null;
}
export type MakeEvolver = (task: Task, params: Params) => Evolver;
