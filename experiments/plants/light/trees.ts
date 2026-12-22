// Trees that grow themselves (Palubicki and others, "Self-organizing tree
// models for image synthesis", 2009). Every bud and leaf throws a shadow
// below it. Each year every bud finds how much light it stands in; what is
// gathered runs down to the root, and comes back up as sap, which at every
// fork is shared out: more to the side that brought more, and more to the
// main shoot than to the branch (Borchert and Honda, 1984). A bud with sap
// enough puts out shoots, towards the light. A branch that has not earned
// its keep is dropped.

import { gaussian, random } from "../shared/kit.ts";

export interface Habit {
  /** How much the main shoot is favoured: over 0.5 tall and pointed, under it wide and bushy. */
  main: number;
  /** Sap for all the light gathered. */
  sap: number;
  /** Pull towards light, and up (negative: down), against going straight on. */
  light: number;
  up: number;
  /** A branch is dropped that gathers less than this for each piece of wood. */
  drop: number;
  /** Angle of side buds (degrees) and turn from one to the next. */
  angle: number;
  turn: number;
}
const N = 72;
const CELL = 0.14;
const FULL = 1;
/** Shadow: how strong just below a leaf, how fast it fades downwards, and how many cells deep. */
const DARK = 0.2;
const FADE = 1.55;
const DEEP = 7;
/** Length of one piece of shoot (m). */
const PIECE = 0.12;

export interface Node {
  x: number;
  y: number;
  z: number;
  /** Direction it was growing in. */
  d: [number, number, number];
  parent: number;
  /** The next piece of the same shoot, and the side branch, or −1; whether a side bud waits here. */
  on: number;
  side: number;
  bud: boolean;
  year: number;
  tree: number;
  /** Which way its side bud points. */
  s: [number, number, number];
  /** Light gathered above here, wood above here, sap that came. */
  q: number;
  size: number;
  v: number;
  gone: boolean;
}
export class Garden {
  nodes: Node[] = [];
  roots: number[] = [];
  shadow = new Float32Array(N * N * N);
  /** Things that stand in the light: cells that are dark for good. */
  walls: { x0: number; x1: number; y1: number; z0: number; z1: number }[] = [];
  year = 0;
  habit: Habit;
  dropped = 0;
  private rand: () => number;
  constructor(places: [number, number][], habit: Habit, seed = 1) {
    this.habit = habit;
    this.rand = random(seed);
    places.forEach(([x, z], t) => {
      this.roots.push(this.nodes.length);
      this.nodes.push(this.make(x, 0, z, [0, 1, 0], -1, t));
    });
  }
  private make(x: number, y: number, z: number, d: [number, number, number], parent: number, tree: number): Node {
    return { x, y, z, d, parent, on: -1, side: -1, bud: false, year: this.year, tree, s: [1, 0, 0], q: 0, size: 0, v: 0, gone: false };
  }
  private cell(v: number): number {
    return Math.floor(v / CELL + N / 2);
  }
  private at(x: number, y: number, z: number): number {
    const [i, j, k] = [this.cell(x), Math.floor(y / CELL), this.cell(z)];
    return i < 0 || k < 0 || j < 0 || i >= N || j >= N || k >= N ? -1 : (j * N + k) * N + i;
  }
  /** Throws the shadow of every tip and leafy piece, a pyramid opening downwards. */
  private shade(): void {
    this.shadow.fill(0);
    for (const n of this.nodes) {
      // Leaves are on wood three years old at most.
      if (n.gone || this.year - n.year > 2) continue;
      const [i, j, k] = [this.cell(n.x), Math.floor(n.y / CELL), this.cell(n.z)];
      for (let q = 0; q <= DEEP; q++) {
        const y = j - q;
        if (y < 0 || y >= N) continue;
        const s = DARK * FADE ** -q;
        for (let a = -q; a <= q; a++) {
          for (let b = -q; b <= q; b++) {
            const [u, w] = [i + a, k + b];
            if (u >= 0 && w >= 0 && u < N && w < N) this.shadow[(y * N + w) * N + u]! += s;
          }
        }
      }
    }
    for (const w of this.walls) {
      for (let j = 0; j < N; j++) {
        for (let k = 0; k < N; k++) {
          for (let i = 0; i < N; i++) {
            const [x, y, z] = [(i + 0.5 - N / 2) * CELL, (j + 0.5) * CELL, (k + 0.5 - N / 2) * CELL];
            if (y > w.y1) continue;
            const dx = Math.max(w.x0 - x, x - w.x1, 0);
            const dz = Math.max(w.z0 - z, z - w.z1, 0);
            const d = Math.hypot(dx, dz);
            // In it nothing grows; beside it, half the sky is gone.
            this.shadow[(j * N + k) * N + i]! += d === 0 ? 9 : 0.75 * Math.max(0, 1 - d / 1.1) * Math.min(1, (w.y1 - y) / 1.2);
          }
        }
      }
    }
  }
  light(x: number, y: number, z: number): number {
    const c = this.at(x, y, z);
    // Its own shadow does not count.
    return c < 0 ? 0 : Math.max(0, Math.min(FULL, FULL - this.shadow[c]! + DARK));
  }
  /** Which way is lighter from here. */
  private brighter(x: number, y: number, z: number): [number, number, number] {
    const g: [number, number, number] = [0, 0, 0];
    for (let a = -2; a <= 2; a++) {
      for (let b = -2; b <= 2; b++) {
        for (let c = -2; c <= 2; c++) {
          if (!a && !b && !c) continue;
          const k = this.at(x + a * CELL, y + b * CELL, z + c * CELL);
          const l = Math.hypot(a, b, c);
          const w = Math.exp(-3 * (k < 0 ? (b < 0 ? 1.5 : 0) : this.shadow[k]!)) / l;
          g[0] += (a / l) * w;
          g[1] += (b / l) * w;
          g[2] += (c / l) * w;
        }
      }
    }
    const l = Math.hypot(...g) || 1;
    return [g[0] / l, g[1] / l, g[2] / l];
  }
  grow(): void {
    const { nodes, habit: h, rand } = this;
    this.shade();
    // Down to the root: light and wood add up. (A node's children always come after it in the list.)
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i]!;
      if (n.gone) continue;
      const l = this.light(n.x, n.y, n.z);
      const tip = n.on < 0 ? l : 0;
      const bud = n.bud && n.side < 0 ? l * 0.7 : 0;
      n.q = tip + bud + (n.on >= 0 ? nodes[n.on]!.q : 0) + (n.side >= 0 ? nodes[n.side]!.q : 0);
      n.size = 1 + (n.on >= 0 ? nodes[n.on]!.size : 0) + (n.side >= 0 ? nodes[n.side]!.size : 0);
    }
    // Branches that do not earn their keep go.
    for (const n of nodes) {
      if (n.gone || n.side < 0) continue;
      const s = nodes[n.side]!;
      if (this.year - s.year > 2 && s.q / s.size < h.drop) {
        this.cut(n.side);
        n.side = -1;
        n.bud = false;
      }
    }
    // Up again: sap, shared at every fork.
    this.year++;
    const old = nodes.length;
    const sap = new Float64Array(old);
    for (const r of this.roots) sap[r] = h.sap * nodes[r]!.q;
    for (let i = 0; i < old; i++) {
      const n = nodes[i]!;
      if (n.gone) continue;
      const v = (n.v = sap[i]!);
      const l = this.light(n.x, n.y, n.z);
      const bud = n.bud && n.side < 0;
      const qm = n.on >= 0 ? nodes[n.on]!.q : l;
      const qs = n.side >= 0 ? nodes[n.side]!.q : bud ? l * 0.7 : 0;
      const sum = h.main * qm + (1 - h.main) * qs;
      const vm = sum > 0 ? (v * h.main * qm) / sum : 0;
      const vs = v - vm;
      if (n.on >= 0) sap[n.on] = vm;
      else this.shoot(i, vm, n.d, false, rand);
      if (n.side >= 0) sap[n.side] = vs;
      else if (bud) this.shoot(i, vs, n.s, true, rand);
    }
  }
  /** A bud with v of sap puts out so many whole pieces. */
  private shoot(from: number, v: number, d: [number, number, number], side: boolean, rand: () => number): void {
    const { nodes, habit: h } = this;
    const count = Math.min(6, Math.floor(v));
    if (count < 1 || nodes.length > 16000) return;
    let at = from;
    let dir = d;
    for (let k = 0; k < count; k++) {
      const p = nodes[at]!;
      const b = this.brighter(p.x, p.y, p.z);
      const g: [number, number, number] = [dir[0] + h.light * b[0] + 0.05 * gaussian(rand), dir[1] + h.light * b[1] + h.up + 0.05 * gaussian(rand), dir[2] + h.light * b[2] + 0.05 * gaussian(rand)];
      const l = Math.hypot(...g) || 1;
      dir = [g[0] / l, g[1] / l, g[2] / l];
      const long = PIECE * Math.min(1.4, v / count);
      const [x, y, z] = [p.x + dir[0] * long, p.y + dir[1] * long, p.z + dir[2] * long];
      if (y < 0.03 || this.walls.some((w) => x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1 && y < w.y1)) return;
      const n = this.make(x, y, z, dir, at, p.tree);
      // Its side bud: turned on from the last, leaning out by so much.
      const spin = ((nodes.length * h.turn + gaussian(rand) * 12) * Math.PI) / 180;
      const lean = (h.angle * Math.PI) / 180;
      const ux: [number, number, number] = Math.abs(dir[1]) < 0.95 ? [dir[2], 0, -dir[0]] : [1, 0, 0];
      const m = Math.hypot(...ux) || 1;
      const a = [ux[0] / m, 0, ux[2] / m] as const;
      const c = [dir[1] * a[2] - dir[2] * a[1], dir[2] * a[0] - dir[0] * a[2], dir[0] * a[1] - dir[1] * a[0]] as const;
      n.s = [0, 1, 2].map((q) => dir[q]! * Math.cos(lean) + (a[q]! * Math.cos(spin) + c[q]! * Math.sin(spin)) * Math.sin(lean)) as [number, number, number];
      n.bud = true;
      nodes.push(n);
      if (k === 0 && side) nodes[from]!.side = nodes.length - 1;
      else nodes[at]!.on = nodes.length - 1;
      at = nodes.length - 1;
    }
  }
  /** Takes off a branch and all on it. */
  cut(i: number): void {
    const stack = [i];
    while (stack.length) {
      const n = this.nodes[stack.pop()!]!;
      if (n.gone) continue;
      n.gone = true;
      this.dropped++;
      if (n.on >= 0) stack.push(n.on);
      if (n.side >= 0) stack.push(n.side);
    }
  }
  /** Saws a branch through at a node, for the pointer. */
  saw(i: number): void {
    const n = this.nodes[i]!;
    if (n.parent < 0) return;
    const p = this.nodes[n.parent]!;
    this.cut(i);
    if (p.on === i) p.on = -1;
    if (p.side === i) p.side = -1;
    // The stump may sprout again.
    p.bud = p.side < 0;
  }
  thickness(tip: number, power: number): Float64Array {
    const r = new Float64Array(this.nodes.length);
    for (let i = this.nodes.length - 1; i >= 0; i--) {
      const n = this.nodes[i]!;
      if (n.gone) continue;
      if (n.on < 0 && n.side < 0) r[i] = tip ** power;
      if (n.parent >= 0) r[n.parent]! += r[i]!;
    }
    return r.map((v) => v ** (1 / power));
  }
  living(tree = -1): number {
    let s = 0;
    for (const n of this.nodes) if (!n.gone && (tree < 0 || n.tree === tree)) s++;
    return s;
  }
  height(tree = -1): number {
    let h = 0;
    for (const n of this.nodes) if (!n.gone && (tree < 0 || n.tree === tree)) h = Math.max(h, n.y);
    return h;
  }
}
export const HABITS: Record<string, Habit> = {
  "Spreading, like an oak": { main: 0.5, sap: 1.55, light: 0.45, up: 0.06, drop: 0.13, angle: 52, turn: 137.5 },
  "Pointed, like a fir": { main: 0.6, sap: 1.45, light: 0.15, up: 0.02, drop: 0.08, angle: 74, turn: 137.5 },
  "Upright, like a poplar": { main: 0.55, sap: 1.5, light: 0.12, up: 0.42, drop: 0.1, angle: 32, turn: 137.5 },
  "Weeping": { main: 0.5, sap: 1.55, light: 0.3, up: -0.22, drop: 0.08, angle: 55, turn: 137.5 },
  "Bushy": { main: 0.42, sap: 1.7, light: 0.4, up: 0.08, drop: 0.1, angle: 48, turn: 137.5 },
};
