// A piece of forest, tree by tree and year by year, after the "gap models" of
// Botkin, Janak and Wallis (1972) and Shugart (1984). Every tree is a stem and
// a crown. It gets the light that the leaves above it let through, grows by
// that, seeds the ground round it, and dies of age, of storms, or, most often,
// because it has hardly grown for want of light.

import { gaussian, random } from "../shared/kit.ts";

export const SIZE = 64;
export interface Species {
  name: string;
  colour: [number, number, number];
  /** Largest stem (cm) and height (m); how thick a stem may grow in a year in full light (cm). */
  thick: number;
  tall: number;
  quick: number;
  /** Years it can live. */
  old: number;
  /** Lives in shade or not: the light it needs to start, and how it grows with light. */
  tolerant: boolean;
  start: number;
  /** Seeds a year, and wood's density (t/m³). */
  seeds: number;
  dense: number;
  pointed: boolean;
}
export const SPECIES: Species[] = [
  { name: "birch", colour: [0.62, 0.74, 0.28], thick: 45, tall: 24, quick: 0.95, old: 110, tolerant: false, start: 0.45, seeds: 60, dense: 0.62, pointed: false },
  { name: "pine", colour: [0.2, 0.42, 0.33], thick: 75, tall: 32, quick: 0.75, old: 260, tolerant: false, start: 0.28, seeds: 26, dense: 0.5, pointed: true },
  { name: "beech", colour: [0.3, 0.52, 0.17], thick: 95, tall: 34, quick: 0.55, old: 320, tolerant: true, start: 0.03, seeds: 22, dense: 0.7, pointed: false },
];
export interface Tree {
  x: number;
  z: number;
  kind: number;
  /** Stem at breast height (cm), and years. */
  d: number;
  age: number;
  light: number;
  /** Growth lately against the best it could do. */
  vigour: number;
}
export const height = (t: Tree): number => 1.3 + (SPECIES[t.kind]!.tall - 1.3) * (1 - Math.exp((-2.2 * t.d) / SPECIES[t.kind]!.thick));
export const crown = (t: Tree): number => 0.35 + 0.33 * t.d ** 0.62 * (SPECIES[t.kind]!.pointed ? 0.72 : 1);
/** Leaf area (m²). */
const leaves = (t: Tree): number => 0.32 * t.d ** 1.65 + 0.3;
/** Wood (kg): a cone and a bit. */
export const mass = (t: Tree): number => 0.45 * Math.PI * (t.d / 200) ** 2 * height(t) * SPECIES[t.kind]!.dense * 1000;
const apart = (a: number, b: number): number => {
  const d = Math.abs(a - b);
  return d > SIZE / 2 ? SIZE - d : d;
};
/** Growth for the light it stands in, 0…1 (Shugart's two curves). */
export const answer = (tolerant: boolean, light: number): number => Math.max(0, tolerant ? 1 - Math.exp(-4.64 * (light - 0.05)) : 1.34 * (1 - Math.exp(-1.136 * (light - 0.08)))) / (tolerant ? 0.988 : 0.87);

export class Stand {
  trees: Tree[] = [];
  year = 0;
  /** Whether seeds fall. Off for a plantation. */
  seeding = true;
  /** One storm in so many years somewhere in the stand (0: none), and how wide a gap it tears (m). */
  storms = 0;
  gap = 9;
  fallen: { x: number; z: number; r: number; year: number }[] = [];
  private rand: () => number;
  constructor(seed = 1) {
    this.rand = random(seed);
  }
  /** Trees of one kind set out in rows, or thrown at random. */
  plant(kind: number, count: number, rows: boolean): void {
    const side = Math.ceil(Math.sqrt(count));
    for (let k = 0; k < count; k++) {
      const [x, z] = rows ? [(((k % side) + 0.5 + 0.12 * gaussian(this.rand)) / side) * SIZE, ((Math.floor(k / side) + 0.5 + 0.12 * gaussian(this.rand)) / side) * SIZE] : [this.rand() * SIZE, this.rand() * SIZE];
      this.trees.push({ x: (x + SIZE) % SIZE, z: (z + SIZE) % SIZE, kind, d: Math.max(0.3, 1 + 0.25 * gaussian(this.rand)), age: 1, light: 1, vigour: 1 });
    }
  }
  private grid: Tree[][] = [];
  private index(): void {
    const n = SIZE / 8;
    this.grid = Array.from({ length: n * n }, () => []);
    for (const t of this.trees) this.grid[Math.floor(t.z / 8) * n + Math.floor(t.x / 8)]!.push(t);
  }
  /** Share of full light at a place and height: every crown above takes its part (Beer and Lambert's law). */
  light(x: number, z: number, h: number, self: Tree | null = null): number {
    const n = SIZE / 8;
    let sum = 0;
    const [a, b] = [Math.floor(x / 8), Math.floor(z / 8)];
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        for (const t of this.grid[((b + j + n) % n) * n + ((a + i + n) % n)]!) {
          if (t === self) continue;
          const top = height(t);
          if (top <= h) continue;
          const r = crown(t);
          const d = Math.hypot(apart(t.x, x), apart(t.z, z));
          if (d >= r * 1.15) continue;
          // As much of it as is above; thinner towards the edge.
          const above = Math.min(1, (top - h) / (top * 0.55));
          sum += (leaves(t) / (Math.PI * r * r)) * above * Math.min(1, (r * 1.15 - d) / (r * 0.4));
        }
      }
    }
    return Math.exp(-0.42 * sum);
  }
  grow(): void {
    this.year++;
    const { rand } = this;
    this.index();
    for (const t of this.trees) {
      const h = height(t) * 0.85;
      const r = crown(t) * 0.55;
      let l = 0;
      for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) l += this.light((t.x + a * r + SIZE) % SIZE, (t.z + b * r + SIZE) % SIZE, h, t) / 5;
      t.light = l;
    }
    const left: Tree[] = [];
    for (const t of this.trees) {
      const s = SPECIES[t.kind]!;
      const f = answer(s.tolerant, t.light);
      const full = s.quick * Math.max(0, 1 - (t.d / s.thick) ** 1.5);
      t.d += full * f * (0.9 + 0.2 * rand());
      t.age++;
      t.vigour += (f - t.vigour) * 0.25;
      // One in fifty reaches its age; and one in three of the starved goes each year.
      const starved = s.tolerant ? 0.09 : 0.2;
      if (rand() < 3.9 / s.old || (t.vigour < starved && rand() < 0.33)) continue;
      left.push(t);
    }
    this.trees = left;
    if (this.storms > 0 && rand() < 1 / this.storms) this.fell(rand() * SIZE, rand() * SIZE, this.gap * (0.6 + 0.8 * rand()));
    if (!this.seeding) return;
    this.index();
    // Seeds: a few from far away, and more the more there are of a kind.
    SPECIES.forEach((s, kind) => {
      const own = this.trees.reduce((a, t) => a + (t.kind === kind && t.d > 8 ? t.d * t.d : 0), 0) / (SIZE * SIZE);
      const many = s.seeds * (0.12 + Math.min(1, own / 12));
      for (let k = 0; k < many; k++) {
        const [x, z] = [rand() * SIZE, rand() * SIZE];
        if (this.light(x, z, 0.3) < s.start) continue;
        if (this.trees.length < 4000) this.trees.push({ x, z, kind, d: 0.5, age: 0, light: 1, vigour: 0.6 });
      }
    });
  }
  /** Everything within so many metres comes down. */
  fell(x: number, z: number, r: number): number {
    const n = this.trees.length;
    this.trees = this.trees.filter((t) => Math.hypot(apart(t.x, x), apart(t.z, z)) > r);
    this.fallen.push({ x, z, r, year: this.year });
    if (this.fallen.length > 12) this.fallen.shift();
    return n - this.trees.length;
  }
  /** Cross-section of all stems of a kind, m² to the hectare. */
  basal(kind: number): number {
    return (this.trees.reduce((a, t) => a + (t.kind === kind ? Math.PI * (t.d / 200) ** 2 : 0), 0) * 10000) / (SIZE * SIZE);
  }
  /** Stems to the hectare, and the average one's wood (kg). */
  crowd(): { stems: number; mass: number } {
    const n = this.trees.length;
    return { stems: (n * 10000) / (SIZE * SIZE), mass: n ? this.trees.reduce((a, t) => a + mass(t), 0) / n : 0 };
  }
}
