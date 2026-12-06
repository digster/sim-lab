// Barnes-Hut (Barnes and Hut, 1986): a quadtree that groups distant bodies.
//
// Put every body in a quadtree: the square around all of them, split into
// four, each quarter split again while it holds more than one body. Each
// node remembers its total mass and centre of mass. To find the force on a
// body, walk the tree from the root: if a node is far enough away (its size
// s over its distance d below the opening angle θ), treat all of it as one
// body at its centre of mass; otherwise open it and look at its children.
// Far-away galaxies become a handful of pulls instead of thousands, and
// the work grows as N log N. θ = 0 opens every node: the direct sum, slowly.
// Unlike the direct sum, the forces are not exactly opposite in pairs, so
// momentum drifts a little.

import type { Bodies } from "../shared/nbody.ts";

export class Quadtree {
  /** Per node: square centre, half-size, mass, centre of mass, first child
   * (or −1 for a leaf), and the body in a leaf (or −1). */
  cx = new Float64Array(0);
  cy = new Float64Array(0);
  half = new Float64Array(0);
  mass = new Float64Array(0);
  mx = new Float64Array(0);
  my = new Float64Array(0);
  child = new Int32Array(0);
  body = new Int32Array(0);
  count = 0;

  private grow(capacity: number): void {
    const copy = <T extends Float64Array | Int32Array>(a: T, make: (n: number) => T): T => {
      const next = make(capacity);
      next.set(a);
      return next;
    };
    this.cx = copy(this.cx, (k) => new Float64Array(k));
    this.cy = copy(this.cy, (k) => new Float64Array(k));
    this.half = copy(this.half, (k) => new Float64Array(k));
    this.mass = copy(this.mass, (k) => new Float64Array(k));
    this.mx = copy(this.mx, (k) => new Float64Array(k));
    this.my = copy(this.my, (k) => new Float64Array(k));
    this.child = copy(this.child, (k) => new Int32Array(k));
    this.body = copy(this.body, (k) => new Int32Array(k));
  }

  private node(cx: number, cy: number, half: number): number {
    if (this.count + 1 > this.cx.length) this.grow(Math.max(64, this.cx.length * 2));
    const k = this.count++;
    this.cx[k] = cx;
    this.cy[k] = cy;
    this.half[k] = half;
    this.mass[k] = 0;
    this.mx[k] = 0;
    this.my[k] = 0;
    this.child[k] = -1;
    this.body[k] = -1;
    return k;
  }

  /** Splits a leaf into four children (consecutive nodes). */
  private split(k: number): void {
    const h = this.half[k]! / 2;
    const first = this.count;
    for (let q = 0; q < 4; q++) {
      this.node(this.cx[k]! + (q & 1 ? h : -h), this.cy[k]! + (q & 2 ? h : -h), h);
    }
    this.child[k] = first;
  }

  private quadrant(k: number, x: number, y: number): number {
    return this.child[k]! + (x >= this.cx[k]! ? 1 : 0) + (y >= this.cy[k]! ? 2 : 0);
  }

  build(b: Bodies): void {
    this.count = 0;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < b.n; i++) {
      minX = Math.min(minX, b.x[i]!);
      maxX = Math.max(maxX, b.x[i]!);
      minY = Math.min(minY, b.y[i]!);
      maxY = Math.max(maxY, b.y[i]!);
    }
    const half = Math.max(maxX - minX, maxY - minY) / 2 + 1e-9;
    this.node((minX + maxX) / 2, (minY + maxY) / 2, half);
    for (let i = 0; i < b.n; i++) this.insert(b, i);
    this.summarise(b, 0);
  }

  private insert(b: Bodies, i: number): void {
    let k = 0;
    const x = b.x[i]!;
    const y = b.y[i]!;
    for (let depth = 0; depth < 64; depth++) {
      if (this.child[k]! >= 0) {
        k = this.quadrant(k, x, y);
        continue;
      }
      if (this.body[k]! < 0) {
        this.body[k] = i;
        return;
      }
      // An occupied leaf: split it and push its body down, then go on.
      const other = this.body[k]!;
      this.body[k] = -1;
      this.split(k);
      const q = this.quadrant(k, b.x[other]!, b.y[other]!);
      this.body[q] = other;
      k = this.quadrant(k, x, y);
    }
    // Bodies at (almost) the same point: keep them in one leaf's mass.
    this.body[k] = i;
  }

  /** Total mass and centre of mass of each node, bottom up. */
  private summarise(b: Bodies, k: number): void {
    if (this.child[k]! < 0) {
      const i = this.body[k]!;
      if (i >= 0) {
        this.mass[k] = b.m[i]!;
        this.mx[k] = b.x[i]!;
        this.my[k] = b.y[i]!;
      }
      return;
    }
    let m = 0, sx = 0, sy = 0;
    for (let q = 0; q < 4; q++) {
      const c = this.child[k]! + q;
      this.summarise(b, c);
      m += this.mass[c]!;
      sx += this.mass[c]! * this.mx[c]!;
      sy += this.mass[c]! * this.my[c]!;
    }
    this.mass[k] = m;
    this.mx[k] = m > 0 ? sx / m : this.cx[k]!;
    this.my[k] = m > 0 ? sy / m : this.cy[k]!;
  }
}

const tree = new Quadtree();
const stack = new Int32Array(4096);

export function lastTree(): Quadtree {
  return tree;
}

export function accelerate(b: Bodies, eps: number, theta: number): void {
  tree.build(b);
  const e2 = eps * eps;
  const t2 = theta * theta;
  // The tree's arrays in locals: read through `tree` they are reloaded on
  // every node visited (the JIT cannot prove `grow` did not replace them).
  const { mass, mx, my, half, child, body } = tree;
  const { n, x, y, ax, ay } = b;
  for (let i = 0; i < n; i++) {
    const xi = x[i]!;
    const yi = y[i]!;
    let axi = 0;
    let ayi = 0;
    let top = 0;
    stack[top++] = 0;
    while (top > 0) {
      const k = stack[--top]!;
      const m = mass[k]!;
      if (m === 0) continue;
      const dx = mx[k]! - xi;
      const dy = my[k]! - yi;
      const d2 = dx * dx + dy * dy;
      const size = 2 * half[k]!;
      const first = child[k]!;
      if (first < 0 || size * size < t2 * d2) {
        if (first < 0 && body[k] === i) continue;
        const r2 = d2 + e2;
        const inv = m / (r2 * Math.sqrt(r2));
        axi += dx * inv;
        ayi += dy * inv;
      } else {
        stack[top++] = first;
        stack[top++] = first + 1;
        stack[top++] = first + 2;
        stack[top++] = first + 3;
      }
    }
    ax[i] = axi;
    ay[i] = ayi;
  }
}
