// Space colonisation (Runions, Lane and Prusinkiewicz, 2007). Strew points
// through the space a crown is to fill: bits of empty air a tree could use.
// Each pulls the nearest twig towards it; a twig grows a step in the middle
// of all its pulls; a point that a twig has come close to is used up. Nobody
// says where to branch. Twigs branch where they are pulled two ways.

import { gaussian, random } from "../shared/kit.ts";

export interface Space {
  shape: "Round" | "Cone" | "Column" | "Umbrella" | "Two crowns" | "A leaf (flat)";
  points: number;
  /** Step of growth, how near a point is used up, how far one can be felt (m). */
  step: number;
  kill: number;
  sight: number;
  /** Pull towards the ground (negative: up), against the points' pull. */
  droop: number;
  trunk: number;
}
/** Whether a place is in the crown. */
export function inside(shape: Space["shape"], trunk: number, x: number, y: number, z: number): boolean {
  const h = y - trunk;
  const r = Math.hypot(x, z);
  switch (shape) {
    case "Cone":
      return h > 0 && h < 2.6 && r < 0.95 * (1 - h / 2.6) + 0.03;
    case "Column":
      return h > 0 && h < 2.7 && r < 0.42 * Math.sin(Math.PI * Math.min(1, 0.15 + (0.85 * h) / 2.7)) ** 0.6;
    case "Umbrella":
      return h > 0.55 - 0.18 * r && h < 1.15 - 0.22 * r * r && r < 1.7;
    case "Two crowns":
      return Math.hypot(x - 0.75, (h - 0.75) * 1.1, z) < 0.72 || Math.hypot(x + 0.7, (h - 1.35) * 1.1, z) < 0.75;
    case "A leaf (flat)": {
      // A blade standing up, its midrib along y.
      const t = h / 2.4;
      return t > 0 && t < 1 && Math.abs(x) < 0.95 * Math.sqrt(t) * (1 - t) ** 0.8 * 1.5 && Math.abs(z) < 0.004;
    }
    default:
      return Math.hypot(x, (h - 1) * 0.92, z) < 1.05;
  }
}
export class Colony {
  /** Points not yet reached: x, y, z each. */
  points: number[] = [];
  /** Nodes: place, parent, and how far from the root. */
  x: number[] = [];
  y: number[] = [];
  z: number[] = [];
  parent: number[] = [];
  age: number[] = [];
  children: number[] = [];
  round = 0;
  done = false;
  readonly space: Space;
  private rand: () => number;
  private grid = new Map<number, number[]>();
  constructor(space: Space, seed = 1) {
    this.space = space;
    this.rand = random(seed);
    const flat = space.shape === "A leaf (flat)";
    for (let k = 0; this.points.length < space.points * 3 && k < space.points * 400; k++) {
      const x = (this.rand() - 0.5) * 3.6;
      const y = space.trunk + this.rand() * 2.8;
      const z = flat ? 0 : (this.rand() - 0.5) * 3.6;
      if (inside(space.shape, space.trunk, x, y, z)) this.points.push(x, y, z);
    }
    this.add(0, 0, 0, -1);
    // The trunk: straight up until the crown can be felt.
    const near = (y: number): boolean => {
      for (let k = 0; k < this.points.length; k += 3) if (Math.hypot(this.points[k]!, this.points[k + 1]! - y, this.points[k + 2]!) < space.sight * 0.8) return true;
      return false;
    };
    for (let i = 1; i < 90 && !near(i * space.step); i++) this.add(0.02 * Math.sin(i * 0.9), i * space.step, 0.02 * Math.cos(i * 0.7), i - 1);
  }
  private key(x: number, y: number, z: number): number {
    const s = this.space.sight;
    return (Math.floor(x / s) + 512) * 1048576 + (Math.floor(y / s) + 512) * 1024 + Math.floor(z / s) + 512;
  }
  private add(x: number, y: number, z: number, parent: number): void {
    const i = this.x.length;
    this.x.push(x);
    this.y.push(y);
    this.z.push(z);
    this.parent.push(parent);
    this.age.push(this.round);
    this.children.push(0);
    if (parent >= 0) this.children[parent]!++;
    const k = this.key(x, y, z);
    const list = this.grid.get(k);
    if (list) list.push(i);
    else this.grid.set(k, [i]);
  }
  /** The node nearest a place, within sight, or −1; and how far. */
  nearest(x: number, y: number, z: number): [number, number] {
    const s = this.space.sight;
    let [best, far] = [-1, s * s];
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        for (let c = -1; c <= 1; c++) {
          for (const i of this.grid.get(this.key(x + a * s, y + b * s, z + c * s)) ?? []) {
            const d = (this.x[i]! - x) ** 2 + (this.y[i]! - y) ** 2 + (this.z[i]! - z) ** 2;
            if (d < far) [best, far] = [i, d];
          }
        }
      }
    }
    return [best, Math.sqrt(far)];
  }
  /** One round of growth: every twig that is pulled takes a step. Returns how many did. */
  grow(): number {
    const { space: s, points: p, rand } = this;
    this.round++;
    const pull = new Map<number, [number, number, number]>();
    for (let k = 0; k < p.length; k += 3) {
      const [i, d] = this.nearest(p[k]!, p[k + 1]!, p[k + 2]!);
      if (i < 0 || d < 1e-9) continue;
      const v = pull.get(i) ?? [0, 0, 0];
      v[0] += (p[k]! - this.x[i]!) / d;
      v[1] += (p[k + 1]! - this.y[i]!) / d;
      v[2] += (p[k + 2]! - this.z[i]!) / d;
      pull.set(i, v);
    }
    const flat = s.shape === "A leaf (flat)";
    let grew = 0;
    for (const [i, v] of pull) {
      if (this.children[i]! > 3) continue;
      const l = Math.hypot(...v);
      let [x, y, z] = l > 0.02 ? [v[0] / l, v[1] / l, v[2] / l] : [rand() - 0.5, rand() - 0.5, flat ? 0 : rand() - 0.5];
      // Its own weight, and a grain of chance, so that two pulls exactly opposed do not hold it still.
      x += 0.12 * gaussian(rand);
      y += 0.12 * gaussian(rand) - s.droop;
      if (!flat) z += 0.12 * gaussian(rand);
      const m = Math.hypot(x, y, z) || 1;
      const [nx, ny, nz] = [this.x[i]! + (x / m) * s.step, this.y[i]! + (y / m) * s.step, this.z[i]! + (z / m) * s.step];
      if (this.nearest(nx, ny, nz)[1] < s.step * 0.25) continue;
      this.add(nx, ny, nz, i);
      grew++;
    }
    // Points that a twig has come close to are used up.
    const kept: number[] = [];
    for (let k = 0; k < p.length; k += 3) if (this.nearest(p[k]!, p[k + 1]!, p[k + 2]!)[1] > s.kill) kept.push(p[k]!, p[k + 1]!, p[k + 2]!);
    this.points = kept;
    if (grew === 0) this.done = true;
    return grew;
  }
  /**
   * Thickness of every node, by Leonardo's rule: a branch is as thick as its
   * twigs together. rⁿ = Σ rⁿ with n = 2 keeps the cross-section; real trees
   * are found between 2 and 3.
   */
  thickness(tip: number, n: number): Float64Array {
    const r = new Float64Array(this.x.length);
    for (let i = this.x.length - 1; i >= 0; i--) {
      if (this.children[i] === 0) r[i] = tip ** n;
      const q = this.parent[i]!;
      if (q >= 0) r[q]! += r[i]!;
    }
    return r.map((v) => v ** (1 / n));
  }
}
