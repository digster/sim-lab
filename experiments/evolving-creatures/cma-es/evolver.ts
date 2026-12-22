// CMA-ES, covariance matrix adaptation (Hansen and Ostermeier, 2001).
//
// The body is given; only the way it moves evolves: each muscle's swing and
// phase, and the beat, a list of numbers. Instead of a crowd, keep a cloud:
// a normal distribution with a centre m, a size σ and a shape C. Each
// generation draws λ points from it, tries them, moves m to the weighted
// average of the best half, and reshapes C so that directions that have
// just paid off are searched further along next time. When steps keep
// agreeing σ grows; when they cancel it shrinks.
//
// The constants are Hansen's defaults ("The CMA Evolution Strategy: A
// Tutorial", 2016).

import { type Genome, type Task, trial } from "../shared/body.ts";
import type { Evolver } from "../shared/evolver.ts";
import { copy, PLANS } from "../shared/genes.ts";
import { C, css, diverging, gaussian, num, type Params, random, type Ui } from "../shared/kit.ts";

/** Symmetric matrix → eigenvalues and eigenvectors (columns), by Jacobi rotations. */
export function eigen(A: number[][]): { values: number[]; vectors: number[][] } {
  const n = A.length;
  const a = A.map((r) => [...r]);
  const v: number[][] = a.map((_, i) => a.map((__, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 30; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += a[p]![q]! ** 2;
    if (off < 1e-22) break;
    for (let p = 0; p < n; p++) {
      for (let q = p + 1; q < n; q++) {
        const apq = a[p]![q]!;
        if (Math.abs(apq) < 1e-30) continue;
        const th = (a[q]![q]! - a[p]![p]!) / (2 * apq);
        const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < n; k++) {
          const x = a[k]![p]!;
          const y = a[k]![q]!;
          a[k]![p] = c * x - s * y;
          a[k]![q] = s * x + c * y;
        }
        for (let k = 0; k < n; k++) {
          const x = a[p]![k]!;
          const y = a[q]![k]!;
          a[p]![k] = c * x - s * y;
          a[q]![k] = s * x + c * y;
          const e = v[k]![p]!;
          const f = v[k]![q]!;
          v[k]![p] = c * e - s * f;
          v[k]![q] = s * e + c * f;
        }
      }
    }
  }
  return { values: a.map((r, i) => r[i]!), vectors: v };
}

/** The search itself, for any list of numbers and any score to raise. */
export class CMA {
  readonly n: number;
  readonly lambda: number;
  m: number[];
  sigma: number;
  C: number[][];
  private mu: number;
  private weights: number[];
  private muEff: number;
  private cSigma: number;
  private dSigma: number;
  private cc: number;
  private c1: number;
  private cMu: number;
  private chi: number;
  private pSigma: number[];
  private pC: number[];
  private B: number[][];
  private D: number[];
  private rand: () => number;
  private age = 0;
  generation = 0;

  constructor(start: readonly number[], sigma: number, rand: () => number, lambda = 0) {
    const n = (this.n = start.length);
    this.m = [...start];
    this.sigma = sigma;
    this.rand = rand;
    this.lambda = lambda || 4 + Math.floor(3 * Math.log(n));
    this.mu = this.lambda >> 1;
    const raw = Array.from({ length: this.mu }, (_, i) => Math.log((this.lambda + 1) / 2) - Math.log(i + 1));
    const sum = raw.reduce((a, b) => a + b, 0);
    this.weights = raw.map((w) => w / sum);
    this.muEff = 1 / this.weights.reduce((a, w) => a + w * w, 0);
    this.cSigma = (this.muEff + 2) / (n + this.muEff + 5);
    this.dSigma = 1 + 2 * Math.max(0, Math.sqrt((this.muEff - 1) / (n + 1)) - 1) + this.cSigma;
    this.cc = (4 + this.muEff / n) / (n + 4 + (2 * this.muEff) / n);
    this.c1 = 2 / ((n + 1.3) ** 2 + this.muEff);
    this.cMu = Math.min(1 - this.c1, (2 * (this.muEff - 2 + 1 / this.muEff)) / ((n + 2) ** 2 + this.muEff));
    this.chi = Math.sqrt(n) * (1 - 1 / (4 * n) + 1 / (21 * n * n));
    this.pSigma = new Array<number>(n).fill(0);
    this.pC = new Array<number>(n).fill(0);
    this.C = start.map((_, i) => start.map((__, j) => (i === j ? 1 : 0)));
    this.B = this.C.map((r) => [...r]);
    this.D = new Array<number>(n).fill(1);
  }

  /** A point from the cloud: m + σ B D z. */
  ask(): number[] {
    const z = this.D.map((d) => d * gaussian(this.rand));
    return this.m.map((m, i) => m + this.sigma * z.reduce((a, q, k) => a + this.B[i]![k]! * q, 0));
  }

  /** The tried points, best first. */
  tell(points: number[][]): void {
    const { n, weights, B, D } = this;
    const old = this.m;
    this.m = old.map((_, i) => weights.reduce((a, w, k) => a + w * points[k]![i]!, 0));
    const y = this.m.map((v, i) => (v - old[i]!) / this.sigma);
    // The step as the cloud sees it: C^(−1/2) y.
    const by = D.map((d, k) => y.reduce((a, v, i) => a + B[i]![k]! * v, 0) / d);
    const white = y.map((_, i) => by.reduce((a, v, k) => a + B[i]![k]! * v, 0));
    const cs = this.cSigma;
    this.pSigma = this.pSigma.map((p, i) => (1 - cs) * p + Math.sqrt(cs * (2 - cs) * this.muEff) * white[i]!);
    const length = Math.hypot(...this.pSigma);
    this.generation++;
    const steady = length / Math.sqrt(1 - (1 - cs) ** (2 * this.generation)) / this.chi < 1.4 + 2 / (n + 1) ? 1 : 0;
    this.pC = this.pC.map((p, i) => (1 - this.cc) * p + steady * Math.sqrt(this.cc * (2 - this.cc) * this.muEff) * y[i]!);
    const keep = 1 - this.c1 - this.cMu + (1 - steady) * this.c1 * this.cc * (2 - this.cc);
    const steps = points.slice(0, this.mu).map((p) => p.map((v, i) => (v - old[i]!) / this.sigma));
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) {
        let r = 0;
        for (let k = 0; k < this.mu; k++) r += weights[k]! * steps[k]![i]! * steps[k]![j]!;
        this.C[i]![j] = this.C[j]![i] = keep * this.C[i]![j]! + this.c1 * this.pC[i]! * this.pC[j]! + this.cMu * r;
      }
    }
    this.sigma *= Math.exp((cs / this.dSigma) * (length / this.chi - 1));
    // The shape changes slowly; its axes are worked out again now and then.
    if (++this.age * (this.c1 + this.cMu) * n * 10 > 1) {
      this.age = 0;
      const { values, vectors } = eigen(this.C);
      this.B = vectors;
      this.D = values.map((v) => Math.sqrt(Math.max(v, 1e-14)));
    }
  }
}

export class Adaptation implements Evolver {
  readonly task: Task;
  readonly history = { at: [] as number[], best: [] as number[], middle: [] as number[] };
  readonly second = "middle one";
  best: Genome;
  bestScore = -Infinity;
  trials = 0;
  readonly cma: CMA;
  private plan: Genome;
  private muscles: number[];
  private tried: { p: number[]; score: number }[] = [];
  private readonly spread: { at: number[]; y: number[] } = { at: [], y: [] };

  constructor(task: Task, params: Params) {
    this.task = task;
    this.plan = PLANS[String(params.plan)] ?? PLANS["Two legs"]!;
    this.muscles = this.plan.links.map((l, i) => (l.swing > 0 ? i : -1)).filter((i) => i >= 0);
    // Every number is scaled so that 1 is a big change: phases start scattered, swings small.
    const rand = random(num(params, "seed", 1));
    const start = [...this.muscles.flatMap(() => [0, 4 * rand()]), 0];
    this.cma = new CMA(start, num(params, "sigma", 0.6), rand, Math.round(num(params, "lambda", 0)));
    this.best = this.build(start);
  }

  get generation(): number {
    return this.cma.generation;
  }

  /** The numbers as a creature: swing squeezed into 0..0.4 and the beat into 0.3..2.2. */
  build(p: number[]): Genome {
    const g = copy(this.plan);
    this.muscles.forEach((l, k) => {
      g.links[l]!.swing = 0.02 + 0.38 / (1 + Math.exp(-p[k * 2]! + 1));
      g.links[l]!.phase = (((p[k * 2 + 1]! / 4) % 1) + 1) % 1;
    });
    g.beat = 0.3 + 1.9 / (1 + Math.exp(-p[p.length - 1]!));
    return g;
  }

  work(): void {
    const p = this.cma.ask();
    const genome = this.build(p);
    const { score } = trial(genome, this.task);
    this.trials++;
    this.tried.push({ p, score });
    if (score > this.bestScore) {
      this.bestScore = score;
      this.best = genome;
    }
    if (this.tried.length < this.cma.lambda) return;
    this.tried.sort((a, b) => b.score - a.score);
    this.history.at.push(this.generation);
    this.history.best.push(this.tried[0]!.score);
    this.history.middle.push(this.tried[this.tried.length >> 1]!.score);
    this.spread.at.push(this.generation);
    this.spread.y.push(this.cma.sigma);
    this.cma.tell(this.tried.map((t) => t.p));
    this.tried = [];
  }

  /** The cloud's shape: how the numbers have learnt to change together, and its size over time. */
  paint(ui: Ui, x: number, y: number, w: number, h: number): void {
    ui.box(x, y, w, h);
    const n = this.cma.n;
    const side = Math.min(h - 40, w * 0.46);
    ui.text("The cloud's shape", x + 9, y + 15, { size: 11, bold: true });
    const c = side / n;
    const C_ = this.cma.C;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const r = C_[i]![j]! / Math.sqrt(C_[i]![i]! * C_[j]![j]!);
        ui.ctx.fillStyle = css(diverging(r));
        ui.ctx.fillRect((x + 9 + j * c) * ui.u, (y + 24 + i * c) * ui.u, c * ui.u + 0.5, c * ui.u + 0.5);
      }
    }
    ui.text(`${n} numbers: red, change together; blue, apart`, x + 9, y + h - 5, { size: 9, colour: C.dim });
    if (this.spread.at.length > 1) {
      ui.chart(x + side + 16, y + 2, w - side - 20, h - 16, {
        title: "Its size σ",
        series: [{ name: "", colour: C.violet, x: this.spread.at, y: this.spread.y }],
        x: { min: 0, max: Math.max(5, this.generation) },
        y: { min: 0, max: Math.max(...this.spread.y) * 1.1 },
      });
    }
  }
}
