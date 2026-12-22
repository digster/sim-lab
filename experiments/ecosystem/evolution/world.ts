// A small world of plants, grazers and hunters. Nothing in it is told what a
// population should do: every animal has an energy budget, spends it on
// living, moving and looking about, earns it by eating, divides it with a
// child when it has enough, and dies when it runs out. Children take after
// their parent, not quite exactly. The rest follows.

import { clamp, gaussian, random } from "../shared/kit.ts";

export const W = 152;
export const H = 88;
/** What a square full of plants is worth. */
const MEAL = 5;
/** The stubble no one can bite off: roots, from which it grows again. */
const STUBBLE = 0.08;
/**
 * What it costs to be alive for a tick, at rest. Kleiber's law (1932): it
 * grows as the three-quarter power of size, so large animals live cheaper for
 * their weight. The part that does not shrink with size is what keeps
 * anything from becoming a speck.
 */
const living = (size: number): number => 0.007 + 0.013 * size ** 0.75;
/** Having a child: some for the making, and more the bigger it is. */
const bearing = (size: number): number => 2 + size;
/** Moving, by the square of speed; and keeping a pair of eyes, by how far they see. */
const moving = (size: number, v: number): number => 0.2 * size * v * v;
const seeing = (sight: number): number => 0.0008 * sight;
export const TRAITS = ["size", "speed", "sight", "thrift"] as const;
export type Trait = (typeof TRAITS)[number];
/** Least and most each trait can be. Thrift is how much an animal saves up, against its size, before it has a child. */
export const RANGE: Record<Trait, [number, number]> = { size: [0.4, 3], speed: [0.05, 1.4], sight: [1, 16], thrift: [1.2, 6] };

export interface Climate {
  /** Plants' growth a tick, how uneven the soil is (0…1), and how strongly children differ. */
  growth: number;
  patchy: number;
  mutation: number;
  /** Seasons: how much growth swings (0…1), over 4,000 ticks. */
  seasons: number;
  /** Share of what is eaten that a hunter can use. */
  use: number;
  /** Whether a few animals wander in when a kind has died out. */
  wanderers: boolean;
}

export class Herd {
  count = 0;
  readonly most: number;
  x: Float32Array;
  y: Float32Array;
  /** Heading, energy, age (ticks), ticks still busy eating. */
  dir: Float32Array;
  energy: Float32Array;
  age: Float32Array;
  busy: Float32Array;
  /** What it is after or running from: +1 chasing, −1 fleeing, 0 grazing or roaming. */
  mood: Int8Array;
  gene: Record<Trait, Float32Array>;
  /** Handed down unchanged but for a slow drift: shows who is related to whom. */
  hue: Float32Array;
  /** How many forebears. */
  line: Float32Array;
  constructor(most: number) {
    this.most = most;
    const make = (): Float32Array => new Float32Array(most);
    this.x = make();
    this.y = make();
    this.dir = make();
    this.energy = make();
    this.age = make();
    this.busy = make();
    this.mood = new Int8Array(most);
    this.gene = { size: make(), speed: make(), sight: make(), thrift: make() };
    this.hue = make();
    this.line = make();
  }
  remove(i: number): void {
    const l = --this.count;
    if (i === l) return;
    for (const a of [this.x, this.y, this.dir, this.energy, this.age, this.busy, this.mood, this.gene.size, this.gene.speed, this.gene.sight, this.gene.thrift, this.hue, this.line]) a[i] = a[l]!;
  }
  mean(t: Trait): number {
    let s = 0;
    for (let i = 0; i < this.count; i++) s += this.gene[t][i]!;
    return this.count ? s / this.count : Number.NaN;
  }
  spread(t: Trait): number {
    const m = this.mean(t);
    let s = 0;
    for (let i = 0; i < this.count; i++) s += (this.gene[t][i]! - m) ** 2;
    return this.count ? Math.sqrt(s / this.count) : 0;
  }
}

/** Side of a square of the index that animals find each other by. */
const BIN = 8;
const BX = Math.ceil(W / BIN);
const BY = Math.ceil(H / BIN);
class Index {
  head = new Int32Array(BX * BY);
  next: Int32Array;
  constructor(most: number) {
    this.next = new Int32Array(most);
  }
  fill(h: Herd): void {
    this.head.fill(-1);
    for (let i = 0; i < h.count; i++) {
      const b = Math.min(BY - 1, Math.floor(h.y[i]! / BIN)) * BX + Math.min(BX - 1, Math.floor(h.x[i]! / BIN));
      this.next[i] = this.head[b]!;
      this.head[b] = i;
    }
  }
}
/** The world has no edges: what goes out on the right comes in on the left. */
const wrap = (v: number, n: number): number => (v < 0 ? v + n : v >= n ? v - n : v);
export const apart = (a: number, b: number, n: number): number => {
  const d = b - a;
  return d > n / 2 ? d - n : d < -n / 2 ? d + n : d;
};

export class World {
  plants = new Float32Array(W * H);
  soil = new Float32Array(W * H);
  grazers = new Herd(6000);
  hunters = new Herd(1500);
  climate: Climate;
  tick = 0;
  /** Since the last look: born, starved, eaten, of old age. */
  born = 0;
  starved = 0;
  eaten = 0;
  aged = 0;
  private rand: () => number;
  private flock: Index;
  private pack: Index;
  private quiet = 0;

  constructor(climate: Climate, seed = 1) {
    this.climate = climate;
    this.rand = random(seed);
    this.flock = new Index(6000);
    this.pack = new Index(1500);
    const waves = Array.from({ length: 14 }, () => ({ kx: Math.round((this.rand() - 0.5) * 9), ky: Math.round((this.rand() - 0.5) * 7), p: this.rand() * 6.3 }));
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let s = 0;
        for (const w of waves) s += Math.cos(2 * Math.PI * ((w.kx * x) / W + (w.ky * y) / H) + w.p);
        this.soil[y * W + x] = s / 4;
        this.plants[y * W + x] = 0.6;
      }
    }
    for (let i = 0; i < 500; i++) this.arrive(this.grazers, { size: 1, speed: 0.35, sight: 5, thrift: 2.6 });
    for (let i = 0; i < 40; i++) this.arrive(this.hunters, { size: 1.4, speed: 0.4, sight: 8, thrift: 3 });
  }
  /** An animal from elsewhere, about average. */
  private arrive(h: Herd, like: Record<Trait, number>, x = this.rand() * W, y = this.rand() * H): void {
    if (h.count >= h.most) return;
    const i = h.count++;
    h.x[i] = x;
    h.y[i] = y;
    h.dir[i] = this.rand() * 6.283;
    for (const t of TRAITS) h.gene[t][i] = clamp(like[t] * (1 + 0.12 * gaussian(this.rand)), ...RANGE[t]);
    h.energy[i] = 5 * h.gene.size[i]!;
    h.age[i] = this.rand() * 800;
    h.busy[i] = 0;
    h.mood[i] = 0;
    h.hue[i] = this.rand();
    h.line[i] = 0;
  }
  private child(h: Herd, i: number): void {
    h.energy[i] = (h.energy[i]! - bearing(h.gene.size[i]!)) * 0.5;
    if (h.count >= h.most) return;
    const k = h.count++;
    const m = this.climate.mutation;
    h.x[k] = wrap(h.x[i]! + this.rand() - 0.5, W);
    h.y[k] = wrap(h.y[i]! + this.rand() - 0.5, H);
    h.dir[k] = this.rand() * 6.283;
    h.energy[k] = h.energy[i]!;
    h.age[k] = 0;
    h.busy[k] = 0;
    h.mood[k] = 0;
    for (const t of TRAITS) h.gene[t][k] = clamp(h.gene[t][i]! * Math.exp(m * gaussian(this.rand)), ...RANGE[t]);
    const hue = h.hue[i]! + 0.012 * gaussian(this.rand);
    h.hue[k] = hue - Math.floor(hue);
    h.line[k] = h.line[i]! + 1;
    this.born++;
  }
  /** Growth just now, with the season in it. */
  season(): number {
    return 1 + this.climate.seasons * Math.sin((this.tick / 4000) * 2 * Math.PI);
  }

  step(): void {
    this.tick++;
    const { plants, soil, grazers: g, hunters: p, climate, rand } = this;
    // Plants: a quarter of the squares each tick, four ticks' growth at once.
    const grow = 4 * climate.growth * this.season();
    for (let i = this.tick & 3; i < plants.length; i += 4) {
      const best = clamp(1 + climate.patchy * soil[i]!, 0.02, 1.8);
      const b = plants[i]!;
      plants[i] = b + grow * (b * (1 - b / best) + 0.02 * best);
    }
    this.flock.fill(g);
    this.pack.fill(p);

    // Grazers.
    for (let i = g.count - 1; i >= 0; i--) {
      const size = g.gene.size[i]!;
      const sight = g.gene.sight[i]!;
      const top = g.gene.speed[i]!;
      if (((this.tick + i) & 3) === 0) {
        // Anyone hunting nearby? Then away from the nearest.
        const [who, dx, dy, d] = this.nearest(this.pack, p, g.x[i]!, g.y[i]!, sight);
        // One that is resting is let be, unless it is close.
        if (who >= 0 && (p.mood[who] === 1 || d < 1.5)) {
          g.dir[i] = Math.atan2(-dy, -dx) + 0.3 * gaussian(rand);
          g.mood[i] = -1;
        } else {
          g.mood[i] = 0;
          // The best of a few places within sight, if better than here.
          let best = plants[Math.floor(g.y[i]!) * W + Math.floor(g.x[i]!)]! + 0.08;
          let to = g.dir[i]! + 0.5 * gaussian(rand);
          for (let k = 0; k < 4; k++) {
            const a = rand() * 6.283;
            const r = 1 + rand() * sight * 0.7;
            const v = plants[Math.floor(wrap(g.y[i]! + r * Math.sin(a), H)) * W + Math.floor(wrap(g.x[i]! + r * Math.cos(a), W))]! / (1 + 0.05 * r);
            if (v > best) {
              best = v;
              to = a;
            }
          }
          g.dir[i] = to;
        }
      }
      const here = Math.floor(g.y[i]!) * W + Math.floor(g.x[i]!);
      const flee = g.mood[i] === -1;
      const v = flee ? top : top * (plants[here]! > 0.35 ? 0.12 : 0.45);
      g.x[i] = wrap(g.x[i]! + v * Math.cos(g.dir[i]!), W);
      g.y[i] = wrap(g.y[i]! + v * Math.sin(g.dir[i]!), H);
      const kleiber = size ** 0.75;
      if (!flee) {
        const bite = 0.05 * kleiber * Math.max(0, plants[here]! - STUBBLE);
        plants[here]! -= bite;
        g.energy[i]! += bite * MEAL;
      }
      g.energy[i]! -= living(size) + moving(size, v) + seeing(sight);
      g.age[i]!++;
      if (g.energy[i]! <= 0) {
        this.starved++;
        g.remove(i);
      } else if (g.age[i]! > 3000 * size ** 0.25) {
        this.aged++;
        g.remove(i);
      } else if (g.energy[i]! > g.gene.thrift[i]! * 4 * size) this.child(g, i);
    }
    this.flock.fill(g);

    // Hunters.
    const taken = new Uint8Array(g.count);
    for (let i = p.count - 1; i >= 0; i--) {
      const size = p.gene.size[i]!;
      const sight = p.gene.sight[i]!;
      const top = p.gene.speed[i]!;
      let v = 0;
      if (p.busy[i]! > 0) {
        p.busy[i]!--;
        p.mood[i] = 0;
      } else {
        // A hunter with plenty in reserve does not bother.
        const hungry = p.energy[i]! < p.gene.thrift[i]! * 4 * size * 0.95;
        const [who, dx, dy, d] = hungry ? this.nearest(this.flock, g, p.x[i]!, p.y[i]!, sight) : [-1, 0, 0, 0];
        if (who >= 0 && !taken[who]) {
          p.dir[i] = Math.atan2(dy, dx);
          p.mood[i] = 1;
          v = Math.min(top, d);
          if (d < 0.7) {
            // Small hunters lose large prey.
            if (rand() < clamp(0.75 * (size / g.gene.size[who]!), 0.05, 0.95)) {
              taken[who] = 1;
              p.energy[i]! += climate.use * (g.energy[who]! + 8 * g.gene.size[who]!);
              p.busy[i] = 50 + (60 * g.gene.size[who]!) / size;
              this.eaten++;
            } else p.busy[i] = 12;
          }
        } else {
          p.mood[i] = 0;
          v = hungry ? top * 0.4 : top * 0.1;
          if (((this.tick + i) & 7) === 0) p.dir[i]! += 0.5 * gaussian(rand);
        }
      }
      p.x[i] = wrap(p.x[i]! + v * Math.cos(p.dir[i]!), W);
      p.y[i] = wrap(p.y[i]! + v * Math.sin(p.dir[i]!), H);
      p.energy[i]! -= 1.4 * living(size) + moving(size, v) + seeing(sight);
      p.age[i]!++;
      if (p.energy[i]! <= 0) {
        this.starved++;
        p.remove(i);
      } else if (p.age[i]! > 5000 * size ** 0.25) {
        this.aged++;
        p.remove(i);
      } else if (p.energy[i]! > p.gene.thrift[i]! * 4 * size) this.child(p, i);
    }
    for (let i = taken.length - 1; i >= 0; i--) if (taken[i]) g.remove(i);

    if (climate.wanderers) {
      this.quiet = g.count === 0 || p.count === 0 ? this.quiet + 1 : 0;
      if (this.quiet > 1200) {
        if (g.count === 0) for (let k = 0; k < 60; k++) this.arrive(g, { size: 1, speed: 0.35, sight: 5, thrift: 2.6 });
        else if (g.count > 400) for (let k = 0; k < 24; k++) this.arrive(p, { size: 1.4, speed: g.mean("speed") * 1.15, sight: 8, thrift: 3 });
        this.quiet = 0;
      }
    }
  }
  /** The nearest of a herd within sight: who, the way there, and how far. */
  private nearest(index: Index, h: Herd, x: number, y: number, sight: number): [number, number, number, number] {
    let best = -1;
    let far = sight * sight;
    let [bx, by] = [0, 0];
    const reach = Math.ceil(sight / BIN);
    const cx = Math.floor(x / BIN);
    const cy = Math.floor(y / BIN);
    for (let j = -reach; j <= reach; j++) {
      for (let i = -reach; i <= reach; i++) {
        const b = ((((cy + j) % BY) + BY) % BY) * BX + ((((cx + i) % BX) + BX) % BX);
        for (let k = index.head[b]!; k >= 0; k = index.next[k]!) {
          if (k >= h.count) continue;
          const dx = apart(x, h.x[k]!, W);
          const dy = apart(y, h.y[k]!, H);
          const d = dx * dx + dy * dy;
          if (d < far) [best, far, bx, by] = [k, d, dx, dy];
        }
      }
    }
    return [best, bx, by, Math.sqrt(far)];
  }
  /** Something done to a place: plants sown or scorched, animals set down or taken away. */
  touch(x: number, y: number, r: number, what: "feed" | "scorch" | "hunters" | "grazers"): void {
    if (what === "hunters" || what === "grazers") {
      const h = what === "hunters" ? this.hunters : this.grazers;
      const like = h.count > 5 ? { size: h.mean("size"), speed: h.mean("speed"), sight: h.mean("sight"), thrift: h.mean("thrift") } : { size: 1.2, speed: 0.38, sight: 7, thrift: 2.8 };
      this.arrive(h, like, wrap(x + (this.rand() - 0.5) * r, W), wrap(y + (this.rand() - 0.5) * r, H));
      return;
    }
    for (let j = -r; j <= r; j++) {
      for (let i = -r; i <= r; i++) {
        if (i * i + j * j > r * r) continue;
        const at = Math.floor(wrap(y + j + H, H) % H) * W + Math.floor(wrap(x + i + W, W) % W);
        this.plants[at] = what === "feed" ? Math.min(1.5, this.plants[at]! + 0.2) : this.plants[at]! * 0.6;
      }
    }
  }
  green(): number {
    return this.plants.reduce((a, b) => a + b, 0) / this.plants.length;
  }
}
