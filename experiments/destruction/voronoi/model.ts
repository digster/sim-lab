// Pre-fractured geometry: the panel was cut into Voronoi cells before
// anything hit it, and the impact only decides which cuts open. No stress
// is worked out. The ball's energy buys crack: starting at the hit and
// working outwards, each edge opens for its area times the material's
// toughness until a set share of the energy is spent (Griffith's bargain,
// 1921, without his physics of where). Cells no longer joined to the frame
// come loose and carry off the momentum the ball lost.

import { type Cell, around, even, voronoi } from "../shared/cells.ts";
import { num, type Params, random } from "../shared/kit.ts";
import { MIDDLE, setup, type Setup } from "../shared/materials.ts";
import type { Model } from "../shared/model.ts";
import { prism, type Soup } from "../shared/paint.ts";
import { Ball, Piece, touch, World } from "../shared/pieces.ts";
import { pull, type Tie, ties } from "../shared/steel.ts";

export class PreCut implements Model {
  readonly ball: Ball;
  readonly dt = 2.5e-4;
  readonly world: World;
  readonly steel: Tie[];
  readonly cells: Cell[];
  /** Whether each cell's edges have opened. */
  readonly open: boolean[][];
  private s: Setup;
  private share: number;
  private area = 0;
  private spent = 0;
  private foot: boolean;
  private rand = random(7);

  constructor(params: Params, aim: [number, number]) {
    this.s = setup(params);
    const m = this.s.material;
    const pattern = String(params.pattern);
    const count = Math.round(num(params, "pieces", m.cells));
    const local: [number, number] = [aim[0], aim[1] - MIDDLE];
    const crowd = pattern.startsWith("Around") || (pattern.startsWith("Suited") && m.name === "Glass");
    const grain = pattern.startsWith("Suited") ? m.grain : 1;
    // Half the seeds crowd the hit; the rest are even, so the far corners are cut too.
    const seeds = crowd ? [...around(Math.round(count * 0.75), local, 3), ...even(Math.round(count * 0.25), 4)] : even(count, 5, grain);
    this.cells = voronoi(seeds, grain);
    this.open = this.cells.map((c) => c.edges.map(() => false));
    this.foot = String(params.held).startsWith("Foot");
    this.share = num(params, "share", 0.5);
    this.ball = new Ball(this.s);
    const pieces = this.cells.map((c) => new Piece(c, m.thickness, m.density));
    this.world = new World(pieces, this.ball, m.bounce);
    this.steel = m.bars ? ties(pieces) : [];
  }

  /** The impact: opens cuts outwards from `at` until the energy is spent, then frees what the frame no longer holds. */
  private shatter(at: number[]): void {
    const { ball, cells, open } = this;
    const pieces = this.world.pieces;
    const m = this.s.material;
    const energy = ball.energy();
    const px = at[0]!;
    const py = at[1]! - MIDDLE;
    const cuts: { i: number; k: number; r: number; cost: number }[] = [];
    cells.forEach((c, i) =>
      c.edges.forEach((e, k) => {
        if (open[i]![k] || (e.to >= 0 && e.to < i)) return;
        // Along the grain wood splits far more cheaply than across it.
        const easy = m.grain > 1 ? (Math.abs(e.normal[1]) > 0.7 ? 0.25 : 3) : 1;
        // Distance blurred a little, so cracks do not stop in a perfect circle.
        cuts.push({ i, k, r: Math.hypot(e.mid[0] - px, e.mid[1] - py) * (0.75 + 0.5 * this.rand()) * Math.sqrt(easy), cost: e.length * m.thickness * m.toughness * easy });
      }),
    );
    cuts.sort((a, b) => a.r - b.r);
    let budget = energy * this.share;
    const before = budget;
    for (const c of cuts) {
      if (c.cost > budget) break;
      budget -= c.cost;
      open[c.i]![c.k] = true;
      const e = cells[c.i]!.edges[c.k]!;
      this.area += e.length * m.thickness;
      if (e.to >= 0) {
        const back = cells[e.to]!.edges.findIndex((f) => f.to === c.i);
        if (back >= 0) open[e.to]![back] = true;
      }
    }
    this.spent += before - budget;
    const slow = Math.sqrt(1 - (before - budget) / energy);
    for (let i = 0; i < 3; i++) ball.v[i] = ball.v[i]! * slow;
    // What still reaches the frame through uncut edges stays.
    const safe = new Set<number>();
    const queue: number[] = [];
    cells.forEach((c, i) =>
      c.edges.forEach((e, k) => {
        if (e.to < 0 && !open[i]![k] && e.length > 1e-6 && pieces[i]!.held && (!this.foot || e.normal[1] < -0.9) && !safe.has(i)) {
          safe.add(i);
          queue.push(i);
        }
      }),
    );
    while (queue.length) {
      const i = queue.pop()!;
      cells[i]!.edges.forEach((e, k) => {
        if (e.to >= 0 && !open[i]![k] && !safe.has(e.to) && pieces[e.to]!.held) {
          safe.add(e.to);
          queue.push(e.to);
        }
      });
    }
    const freed = pieces.filter((p, i) => p.held && !safe.has(i));
    for (const p of freed) p.release();
    // One blow shared out: pieces near the hit leave with the ball, further
    // ones more slowly, and the ball loses exactly the momentum they gain.
    const reach = 2.2 * ball.radius;
    const weight = freed.map((p) => Math.exp(-((p.x[0]! - at[0]!) ** 2 + (p.x[1]! - at[1]!) ** 2) / (2 * reach * reach)));
    const loaded = freed.reduce((sum, p, i) => sum + p.mass * weight[i]!, 0);
    const u = ball.v.map((v) => (v * ball.mass) / (ball.mass + loaded));
    freed.forEach((p, i) => {
      const w = weight[i]!;
      for (let k = 0; k < 3; k++) p.v[k] = u[k]! * w;
      for (let k = 0; k < 3; k++) p.w[k] = (this.rand() - 0.5) * 10 * w;
    });
    ball.v = u;
  }

  step(): void {
    const { ball, world, dt } = this;
    const n = [0, 0, 0];
    for (const p of world.pieces) {
      if (!p.held) continue;
      const depth = touch(p, ball.x, ball.radius, n);
      if (depth <= 0) continue;
      const approach = -(ball.v[0]! * n[0]! + ball.v[1]! * n[1]! + ball.v[2]! * n[2]!);
      if (approach < 1) continue;
      this.shatter([ball.x[0]! - n[0]! * ball.radius, ball.x[1]! - n[1]! * ball.radius, 0]);
      break;
    }
    pull(this.steel, dt);
    world.gravity(dt);
    ball.v[1] = ball.v[1]! - 9.81 * dt;
    world.step(dt);
  }

  paint(out: Soup): void {
    const m = this.s.material;
    this.world.pieces.forEach((p, i) => prism(out, p, (k) => this.open[i]![k]! || p.cell.edges[k]!.to < 0, m.colour, m.inside));
  }
  loose(): number {
    return this.world.pieces.reduce((n, p) => n + (p.held ? 0 : 1), 0);
  }
  cracked(): number {
    return this.area;
  }
  notes(): [string, string][] {
    return [["energy spent on cracks", `${Math.round(this.spent)} J`]];
  }
}
