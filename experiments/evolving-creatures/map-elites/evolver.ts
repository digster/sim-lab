// MAP-Elites (Mouret and Clune, 2015): not one winner but a whole map of
// them. Creatures are sorted by what they are like, here how tall they
// stand for their length and how much of the time some part of them is on the
// ground (or, in water, how fast they beat), into a grid of boxes, and each box keeps only its best. A child of
// a random box goes to the box it belongs in and stays if that box is empty
// or its keeper is worse. Nobody competes with a creature unlike itself, so
// odd bodies survive long enough to become good, and good ones often
// descend from them.

import { type Genome, type Task, trial } from "../shared/body.ts";
import type { Evolver } from "../shared/evolver.ts";
import { hatch, mutate } from "../shared/genes.ts";
import { C, clamp, css, num, type Params, ramp, random, type Ui } from "../shared/kit.ts";

export const ACROSS = 14;
export const UP = 9;

interface Keeper {
  genome: Genome;
  score: number;
}

export class Elites implements Evolver {
  readonly task: Task;
  readonly history = { at: [] as number[], best: [] as number[], middle: [] as number[] };
  readonly second = "average box";
  best: Genome;
  bestScore = -Infinity;
  trials = 0;
  readonly boxes: (Keeper | null)[] = new Array<Keeper | null>(ACROSS * UP).fill(null);
  private rand: () => number;
  private strength: number;
  private start: number;

  constructor(task: Task, params: Params) {
    this.task = task;
    this.rand = random(num(params, "seed", 1));
    this.strength = num(params, "mutation", 1);
    this.start = Math.round(num(params, "start", 200));
    this.best = hatch(this.rand);
  }

  /** In batches of a hundred trials, to have something to count. */
  get generation(): number {
    return Math.floor(this.trials / 100);
  }
  get filled(): number {
    return this.boxes.reduce((n, b) => n + (b ? 1 : 0), 0);
  }

  work(): void {
    const kept = this.boxes.filter((b): b is Keeper => b !== null);
    const genome = this.trials < this.start || kept.length === 0 ? hatch(this.rand) : mutate(kept[Math.floor(this.rand() * kept.length)]!.genome, this.rand, this.strength, true);
    const { score, body } = trial(genome, this.task);
    this.trials++;
    // What it is like: tall or long, hopping or shuffling.
    const xs = genome.joints.map((j) => j.x);
    const ys = genome.joints.map((j) => j.y);
    const tall = Math.max(...ys) - Math.min(...ys);
    const long = Math.max(...xs) - Math.min(...xs);
    const upright = Math.atan2(tall, long) / (Math.PI / 2);
    const other = this.task === "Swim" ? (genome.beat - 0.3) / 1.901 : body.touching / Math.max(body.steps, 1);
    const i = clamp(Math.floor(upright * ACROSS), 0, ACROSS - 1);
    const j = clamp(Math.floor(other * UP), 0, UP - 1);
    const box = this.boxes[j * ACROSS + i];
    if (!box || score > box.score) this.boxes[j * ACROSS + i] = { genome, score };
    if (score > this.bestScore) {
      this.bestScore = score;
      this.best = genome;
    }
    if (this.trials % 100 === 0) {
      const now = this.boxes.filter((b): b is Keeper => b !== null);
      this.history.at.push(this.generation);
      this.history.best.push(this.bestScore);
      this.history.middle.push(now.reduce((a, b) => a + b.score, 0) / now.length);
    }
  }

  paint(ui: Ui, x: number, y: number, w: number, h: number): void {
    ui.box(x, y, w, h);
    ui.text(`The map: ${this.filled} of ${ACROSS * UP} boxes filled`, x + 9, y + 15, { size: 11, bold: true });
    const cw = (w - 34) / ACROSS;
    const ch = (h - 42) / UP;
    const top = Math.max(0.1, this.bestScore);
    this.boxes.forEach((b, k) => {
      const i = k % ACROSS;
      const j = Math.floor(k / ACROSS);
      const bx = x + 26 + i * cw;
      const by = y + 24 + (UP - 1 - j) * ch;
      ui.ctx.fillStyle = b ? css(ramp(Math.max(0, b.score) / top)) : "rgba(255,255,255,0.05)";
      ui.ctx.fillRect(bx * ui.u, by * ui.u, (cw - 1) * ui.u, (ch - 1) * ui.u);
    });
    ui.text("long", x + 26, y + h - 5, { size: 9, colour: C.dim });
    ui.text("tall", x + w - 9, y + h - 5, { size: 9, colour: C.dim, align: "right" });
    ui.text(this.task === "Swim" ? "faster beat ↑" : "more on the ground ↑", x + w / 2, y + h - 5, { size: 9, colour: C.dim, align: "center" });
  }

  pick(x: number, y: number, w: number, h: number): { genome: Genome; name: string } | null {
    const i = Math.floor((x - 26) / ((w - 34) / ACROSS));
    const j = UP - 1 - Math.floor((y - 24) / ((h - 42) / UP));
    const b = i >= 0 && j >= 0 && i < ACROSS && j < UP ? this.boxes[j * ACROSS + i] : null;
    return b ? { genome: b.genome, name: `keeper of box ${i + 1}, ${j + 1}` } : null;
  }
}
