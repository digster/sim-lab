// A town on a grid of plots. Every year what goes where is decided by who can
// pay most for it: homes by how many jobs are near, shops and offices by how
// many people are. Nearness is measured along the roads. What traffic there is
// follows from who lives where; busy roads are widened, and land beside them
// goes to business. Where land is dear, building goes up. Where people want to
// be and there is no road, one is built.

import { random } from "../shared/kit.ts";

export const N = 44;
export const EMPTY = 0;
export const ROAD = 1;
export const HOME = 2;
export const WORK = 3;
export const PARK = 4;
export const WATER = 5;
export interface Policy {
  /** New floors of homes wanted a year; share of trips' distance that costs; how much people like parks. */
  demand: number;
  distance: number;
  green: number;
  /** Highest building allowed (floors, 0: as high as it pays). */
  limit: number;
  /** How much noise and crowding put people off. */
  quiet: number;
}
const AROUND = [1, -1, N, -N] as const;
export class Town {
  use = new Uint8Array(N * N);
  floors = new Float32Array(N * N);
  /** Reach of jobs and of people along the roads; what land is worth; cars on each road. */
  jobs = new Float32Array(N * N);
  people = new Float32Array(N * N);
  value = new Float32Array(N * N);
  cars = new Float32Array(N * N);
  year = 0;
  population = 0;
  work = 0;
  /** Average trip to work (plots of road). */
  trip = 0;
  private rand: () => number;
  constructor(seed = 1, water = false) {
    this.rand = random(seed);
    const mid = Math.floor(N / 2);
    if (water) {
      for (let x = 0; x < N; x++) {
        const y = Math.round(mid + 6 + 5 * Math.sin(x / 7 + seed));
        for (let k = 0; k < 3; k++) if (y + k < N) this.use[(y + k) * N + x] = WATER;
      }
    }
    // It begins as a crossing with an inn and a few houses.
    for (let k = -3; k <= 3; k++) {
      this.use[mid * N + mid + k] = ROAD;
      this.use[(mid + k) * N + mid] = ROAD;
    }
    for (const [dx, dy, what] of [[1, 1, WORK], [-1, 1, HOME], [1, -1, HOME], [-1, -1, HOME], [2, 1, HOME], [-2, -1, HOME]] as const) {
      const i = (mid + dy) * N + mid + dx;
      this.use[i] = what;
      this.floors[i] = 1;
    }
  }
  private inside(i: number, d: number): boolean {
    const x = i % N;
    return i + d >= 0 && i + d < N * N && !(d === 1 && x === N - 1) && !(d === -1 && x === 0);
  }
  roadside(i: number): number {
    for (const d of AROUND) if (this.inside(i, d) && this.use[i + d] === ROAD) return i + d;
    return -1;
  }
  /** Spreads something along the roads, a share lost at every plot: how much of it can be reached from each. */
  private reach(from: Float32Array, out: Float32Array, keep: number): void {
    const { use } = this;
    const now = new Float32Array(N * N);
    // What stands beside a road is brought onto it.
    for (let i = 0; i < N * N; i++) {
      if (from[i]! <= 0) continue;
      const r = this.roadside(i);
      if (r >= 0) now[r]! += from[i]!;
    }
    out.set(now);
    // Best-first would give each its shortest way; rounds of handing on do nearly as well on a grid this size.
    for (let k = 0; k < 46; k++) {
      for (let i = 0; i < N * N; i++) {
        if (use[i] !== ROAD) continue;
        let s = 0;
        let ways = 0;
        for (const d of AROUND) {
          if (!this.inside(i, d) || use[i + d] !== ROAD) continue;
          s += out[i + d]!;
          ways++;
        }
        // Wide roads are quicker.
        const quick = keep ** (1 / (1 + 0.35 * Math.log1p(this.cars[i]! / 60)));
        out[i] = now[i]! + (ways ? (quick * s) / Math.max(ways, 1.6) : 0);
      }
    }
    for (let i = 0; i < N * N; i++) {
      if (use[i] === ROAD || use[i] === WATER) continue;
      const r = this.roadside(i);
      out[i] = r >= 0 ? out[r]! : 0;
    }
  }
  /** Everyone drives to work: down from home towards where the jobs are thickest. Cars add up like water in streams. */
  private traffic(): void {
    const { use, jobs, cars, floors } = this;
    const flow = new Float32Array(N * N);
    const roads: number[] = [];
    for (let i = 0; i < N * N; i++) {
      if (use[i] === ROAD) roads.push(i);
      if (use[i] === HOME) {
        const r = this.roadside(i);
        if (r >= 0) flow[r]! += floors[i]! * 4;
      }
    }
    // From the places least like the centre to those most like it.
    roads.sort((a, b) => jobs[a]! - jobs[b]!);
    let steps = 0;
    let all = 0;
    for (const i of roads) {
      let best = -1;
      for (const d of AROUND) if (this.inside(i, d) && use[i + d] === ROAD && jobs[i + d]! > jobs[i]! && (best < 0 || jobs[i + d]! > jobs[best]!)) best = i + d;
      // Some of them have arrived.
      const here = AROUND.reduce((s, d) => s + (this.inside(i, d) && use[i + d] === WORK ? floors[i + d]! * 6 : 0), 0);
      const go = Math.max(0, flow[i]! - here);
      steps += flow[i]!;
      if (best >= 0) flow[best]! += go;
    }
    for (let i = 0; i < N * N; i++) {
      if (use[i] === HOME) all += floors[i]! * 4;
      cars[i]! += (flow[i]! - cars[i]!) * 0.4;
    }
    this.trip = all ? steps / all : 0;
  }
  grow(p: Policy): void {
    this.year++;
    const { use, floors, jobs, people, value, cars, rand } = this;
    const n = N * N;
    const homes = new Float32Array(n);
    const works = new Float32Array(n);
    let [pop, work] = [0, 0];
    for (let i = 0; i < n; i++) {
      if (use[i] === HOME) pop += homes[i] = floors[i]! * 8;
      if (use[i] === WORK) work += works[i] = floors[i]! * 14;
    }
    this.population = pop;
    this.work = work;
    const keep = Math.exp(-p.distance);
    this.reach(works, jobs, keep);
    this.reach(homes, people, keep);
    this.traffic();
    // What each would pay for every plot by a road.
    const near = (i: number, what: number): number => {
      let s = 0;
      const [x, y] = [i % N, Math.floor(i / N)];
      for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (x + a >= 0 && y + b >= 0 && x + a < N && y + b < N && use[(y + b) * N + x + a] === what) s += 1 / (1 + Math.hypot(a, b));
      return s;
    };
    const live = new Float32Array(n);
    const trade = new Float32Array(n);
    const jobsWanted = pop * 0.5;
    for (let i = 0; i < n; i++) {
      if (use[i] === ROAD || use[i] === WATER) continue;
      const r = this.roadside(i);
      const noise = r >= 0 ? cars[r]! / 160 : 0;
      live[i] = Math.log1p(jobs[i]! * 0.12) + p.green * 0.35 * (near(i, PARK) + 0.6 * near(i, WATER)) - p.quiet * (noise + 0.12 * near(i, WORK));
      // Business wants customers, passers-by, and other business.
      trade[i] = Math.log1p(people[i]! * 0.05) + 0.5 * Math.log1p((r >= 0 ? cars[r]! : 0) / 40) + 0.22 * near(i, WORK) - 0.9 + Math.min(0.8, Math.max(-1.2, (jobsWanted - work) / Math.max(jobsWanted, 40)));
      value[i]! += (Math.max(live[i]!, trade[i]!, 0) - value[i]!) * 0.3;
    }
    // New building goes to the best plots; how much depends on how many want to come.
    const wish = (jobsLeft: number): number => (jobsLeft > 0 ? 1 : 0.4);
    let build = Math.round(p.demand * (0.6 + 0.02 * Math.sqrt(pop)) * wish(work - pop * 0.35));
    const open: { i: number; worth: number; what: number }[] = [];
    for (let i = 0; i < n; i++) {
      if (use[i] === ROAD || use[i] === WATER || use[i] === PARK || this.roadside(i) < 0) continue;
      const what = trade[i]! > live[i]! + (use[i] === HOME ? 0.35 : 0) - (use[i] === WORK ? 0.35 : 0) ? WORK : HOME;
      const v = Math.max(trade[i]!, live[i]!);
      // The next floor costs more the higher it is.
      const cost = use[i] === EMPTY ? 0.25 : 1.05 * floors[i]! ** (what === WORK ? 0.62 : 0.8);
      if (p.limit > 0 && floors[i]! >= p.limit && what === use[i]) continue;
      open.push({ i, worth: v - cost + 0.25 * rand(), what });
    }
    open.sort((a, b) => b.worth - a.worth);
    for (const o of open) {
      if (build <= 0 || o.worth <= 0.15) break;
      if (use[o.i] !== o.what) {
        use[o.i] = o.what;
        floors[o.i] = Math.max(1, floors[o.i]! * 0.8);
      } else floors[o.i]! += o.what === WORK ? 1 + 0.08 * floors[o.i]! : 1;
      build--;
    }
    // Places that no longer pay lose a floor, and in the end the house.
    for (let i = 0; i < n; i++) {
      if ((use[i] === HOME || use[i] === WORK) && Math.max(live[i]!, trade[i]!) < 0.05 && rand() < 0.1) {
        floors[i]! -= 1;
        if (floors[i]! <= 0) {
          use[i] = EMPTY;
          floors[i] = 0;
        }
      }
    }
    this.roads(p);
  }
  /** Extends the roads where land without one would be worth having. */
  private roads(p: Policy): void {
    const { use, jobs, rand } = this;
    const empty = this.use.reduce((s, u, i) => s + (u === EMPTY && this.roadside(i) >= 0 ? 1 : 0), 0);
    // Only when building land by a road is running short.
    const want = empty < 26 + 0.01 * this.population ? 1 + Math.floor(this.population / 4000) : 0;
    for (let k = 0; k < want; k++) {
      let best: { at: number; d: number; long: number; worth: number } | null = null;
      for (let t = 0; t < 160; t++) {
        const at = Math.floor(rand() * N * N);
        if (use[at] !== ROAD) continue;
        const d = AROUND[Math.floor(rand() * 4)]!;
        const side = Math.abs(d) === 1 ? N : 1;
        // A straight run over open ground, not right beside another road going the same way.
        let long = 0;
        let new_ = 0;
        let i = at;
        let bridge = 0;
        let razed = 0;
        while (this.inside(i, d) && long < 9) {
          i += d;
          if (use[i] === ROAD) break;
          if (use[i] === WATER) {
            if (++bridge > 4) break;
          } else if ((use[i] === HOME || use[i] === WORK) && long === 0 && this.floors[i]! <= 3) razed++; // a low house in the way is bought and pulled down
          else if (use[i] !== EMPTY) break;
          const beside = [side, -side].filter((s) => this.inside(i, s) && use[i + s] === ROAD).length;
          if (long > 0 && beside && this.inside(i, d) && use[i + d] !== ROAD) break;
          if (long === 0 && beside) break;
          for (const s of [side, -side]) if (this.inside(i, s) && use[i + s] === EMPTY && this.roadside(i + s) < 0) new_++;
          long++;
        }
        if (long < 3 || new_ < 3) continue;
        const joins = this.inside(i, d) && use[i] === ROAD ? 1.5 : 0;
        const worth = Math.log1p(jobs[at]! * 0.12) * (1 + 0.12 * new_) + joins - bridge * 0.35 * (1 + p.distance) - razed * 0.8;
        if (!best || worth > best.worth) best = { at, d, long, worth };
      }
      if (!best) return;
      let i = best.at;
      for (let q = 0; q < best.long; q++) {
        i += best.d;
        use[i] = ROAD;
        this.floors[i] = 0;
      }
    }
  }
}
