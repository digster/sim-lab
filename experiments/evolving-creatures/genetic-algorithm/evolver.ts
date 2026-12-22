// A genetic algorithm (Holland, 1975; for bodies, Karl Sims, 1994).
//
// Each generation every creature is tried. The best few go on unchanged;
// the rest are children of parents chosen by small tournaments: pick a few
// at random, the best of them breeds. A child is a copy with small random
// changes, now and then to the body plan itself. No gradient, no model of
// why anything works: only trying, keeping and copying with mistakes.

import { type Genome, type Task, trial } from "../shared/body.ts";
import type { Evolver } from "../shared/evolver.ts";
import { hatch, mutate } from "../shared/genes.ts";
import { C, num, type Params, random, type Ui } from "../shared/kit.ts";
import { drawGenome } from "../shared/figure.ts";

interface One {
  genome: Genome;
  score: number;
}

export class Genetic implements Evolver {
  readonly task: Task;
  readonly history = { at: [] as number[], best: [] as number[], middle: [] as number[] };
  readonly second = "middle one";
  best: Genome;
  bestScore = -Infinity;
  trials = 0;
  generation = 0;
  /** The last finished generation, best first. */
  shown: One[] = [];
  private now: One[] = [];
  private queue: Genome[];
  private rand: () => number;
  private size: number;
  private strength: number;
  private fresh: number;

  constructor(task: Task, params: Params) {
    this.task = task;
    this.rand = random(num(params, "seed", 1));
    this.size = Math.round(num(params, "population", 80));
    this.strength = num(params, "mutation", 1);
    this.fresh = 0.04;
    this.queue = Array.from({ length: this.size }, () => hatch(this.rand));
    this.best = this.queue[0]!;
  }

  work(): void {
    const genome = this.queue.pop()!;
    const { score } = trial(genome, this.task);
    this.trials++;
    this.now.push({ genome, score });
    if (score > this.bestScore) {
      this.bestScore = score;
      this.best = genome;
    }
    if (this.queue.length === 0) this.breed();
  }

  private breed(): void {
    const all = this.now.sort((a, b) => b.score - a.score);
    this.shown = all;
    this.now = [];
    this.history.at.push(this.generation);
    this.history.best.push(all[0]!.score);
    this.history.middle.push(all[all.length >> 1]!.score);
    this.generation++;
    const pick = (): Genome => {
      let best = all[Math.floor(this.rand() * all.length)]!;
      for (let k = 1; k < 4; k++) {
        const other = all[Math.floor(this.rand() * all.length)]!;
        if (other.score > best.score) best = other;
      }
      return best.genome;
    };
    // The best few unchanged, some newcomers so the crowd never becomes one family, and children.
    const elite = Math.max(1, Math.round(this.size * 0.05));
    const newcomers = Math.round(this.size * this.fresh);
    this.queue = all.slice(0, elite).map((o) => o.genome);
    for (let i = 0; i < newcomers; i++) this.queue.push(hatch(this.rand));
    while (this.queue.length < this.size) this.queue.push(mutate(pick(), this.rand, this.strength, true));
  }

  /** The generation as a crowd, best first. */
  paint(ui: Ui, x: number, y: number, w: number, h: number): void {
    ui.box(x, y, w, h);
    ui.text("The last generation, best first", x + 9, y + 15, { size: 11, bold: true });
    const [cols, rows] = grid(w, h);
    this.shown.slice(0, cols * rows).forEach((o, k) => {
      const cw = (w - 12) / cols;
      const ch = (h - 26) / rows;
      const cx = x + 6 + (k % cols) * cw;
      const cy = y + 22 + Math.floor(k / cols) * ch;
      drawGenome(ui, o.genome, cx + 3, cy + 2, cw - 6, ch - 15);
      ui.text(o.score.toFixed(1), cx + cw / 2, cy + ch - 3, { size: 9, colour: C.dim, align: "center" });
    });
  }
  pick(x: number, y: number, w: number, h: number): { genome: Genome; name: string } | null {
    const [cols, rows] = grid(w, h);
    const k = Math.floor((y - 22) / ((h - 26) / rows)) * cols + Math.floor((x - 6) / ((w - 12) / cols));
    const o = this.shown[k];
    return o ? { genome: o.genome, name: `number ${k + 1} of generation ${this.generation - 1}` } : null;
  }
}
const grid = (w: number, h: number): [number, number] => [Math.max(3, Math.floor(w / 46)), Math.max(1, Math.floor((h - 26) / 50))];
