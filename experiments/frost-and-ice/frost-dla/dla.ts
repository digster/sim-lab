// Diffusion-limited aggregation on a grid: the model behind the Frost
// sketch (main.ts draws it). No DOM and no Lab, so the experiment's tests
// can run it in Node.
//
// Water molecules in the air wander at random (Brownian motion). When one
// touches frost already on the glass, it may freeze there. Tips of the
// frost stick out into the air and catch wanderers before they can reach
// the hollows behind them, so tips grow faster and split: the branching,
// fern-like frost of a window pane (Witten and Sander, 1981).
//
// The frost starts from the pane's cold bottom edge. Many walkers move at
// once; each one that leaves, or wanders too far above the frost, starts
// again 40 to 80 rows above the frost in a random column: far enough to
// diffuse before arriving (closer, they would land almost straight down and
// pack densely), near enough to keep the walks short. (Measuring from the
// single highest tip instead lets that tip catch nearly all of them: one
// spike grows and the rest of the pane waits.) Once the frost reaches the
// top of the pane, the pane is covered and growth stops; melting a hole
// (warm breath) sends the walkers into the hole, and frost creeps back in
// from its edges.

/** A small, fast, seedable random number generator (mulberry32). */
export function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface FrostParams {
  /** Chance a walker touching frost freezes there (1: always). */
  stickiness: number;
  /** Bias of each step towards the cold edge (0: none, 1: strong). */
  drift: number;
}

export class Frost {
  readonly width: number;
  readonly height: number;
  /** 0 for open air, else the order in which the cell froze (1 for the
   * cold edge, then 2, 3, ...): every cell's freeze is numbered, so its age
   * and the order of growth are known exactly. */
  readonly frozen: Uint32Array;
  /** Walker positions: x, y pairs. */
  readonly walkers: Int32Array;
  /** The highest frozen row (smallest y: rows run top to bottom). */
  top: number;
  /** The highest frozen row in each column. */
  readonly columnTop: Int32Array;
  /** Cells frozen so far, counting the cold edge as one. */
  count = 1;
  /** The frost has reached the top: walkers now only refill melted holes. */
  full = false;
  /** The last hole melted, where walkers start once the pane is full. */
  private hole: { x: number; y: number; r: number } | null = null;
  private readonly rand: () => number;

  constructor(width: number, height: number, walkers: number, seed = 1) {
    this.width = width;
    this.height = height;
    this.frozen = new Uint32Array(width * height);
    this.walkers = new Int32Array(walkers * 2);
    this.rand = random(seed);
    // The cold edge: the bottom row is frost.
    for (let x = 0; x < width; x++) this.frozen[(height - 1) * width + x] = 1;
    this.top = height - 1;
    this.columnTop = new Int32Array(width).fill(height - 1);
    for (let i = 0; i < walkers; i++) this.respawn(i);
  }

  /** The pane wraps round at its sides, for walkers and frost alike. */
  isFrozen(x: number, y: number): boolean {
    const wx = (x + this.width) % this.width;
    return y >= 0 && y < this.height && this.frozen[y * this.width + wx] !== 0;
  }

  /** Puts walker `i` back in the band just above the frost; once the pane
   * is full, inside the last melted hole, or parks it (x = −1) if there is
   * none. */
  private respawn(i: number): void {
    if (!this.full && this.top <= 1) this.full = true;
    if (!this.full) {
      const x = Math.floor(this.rand() * this.width);
      this.walkers[2 * i] = x;
      this.walkers[2 * i + 1] = Math.max(0, (this.columnTop[x] ?? 0) - 40 - Math.floor(this.rand() * 40));
      return;
    }
    if (this.hole) {
      const a = this.rand() * 2 * Math.PI;
      const d = Math.sqrt(this.rand()) * this.hole.r;
      this.walkers[2 * i] = Math.floor(this.hole.x + Math.cos(a) * d);
      this.walkers[2 * i + 1] = Math.floor(this.hole.y + Math.sin(a) * d);
    } else {
      this.walkers[2 * i] = -1;
    }
  }

  private touchesFrost(x: number, y: number): boolean {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if ((dx !== 0 || dy !== 0) && this.isFrozen(x + dx, y + dy)) return true;
      }
    }
    return false;
  }

  /** Moves every walker `moves` times, freezing those that stick. Returns
   * how many cells froze. */
  step(params: FrostParams, moves: number): number {
    let froze = 0;
    const count = this.walkers.length / 2;
    // Up with probability ¼(1 − drift), down ¼(1 + drift), left and right ¼.
    const up = 0.25 * (1 - params.drift);
    for (let m = 0; m < moves; m++) {
      for (let i = 0; i < count; i++) {
        let x = this.walkers[2 * i] ?? 0;
        let y = this.walkers[2 * i + 1] ?? 0;
        if (x < 0) continue; // parked
        const r = this.rand();
        if (r < up) y -= 1;
        else if (r < 0.5) y += 1;
        else if (r < 0.75) x -= 1;
        else x += 1;
        x = (x + this.width) % this.width;
        if (y < 0 || (!this.full && y < (this.columnTop[x] ?? 0) - 120)) {
          this.respawn(i);
          continue;
        }
        if (this.isFrozen(x, y)) {
          // Never step into frost: stay where it was.
          continue;
        }
        if (this.touchesFrost(x, y) && this.rand() < params.stickiness) {
          this.count++;
          this.frozen[y * this.width + x] = this.count;
          if (y < this.top) this.top = y;
          if (y < (this.columnTop[x] ?? 0)) this.columnTop[x] = y;
          froze++;
          this.respawn(i);
          continue;
        }
        this.walkers[2 * i] = x;
        this.walkers[2 * i + 1] = y;
      }
    }
    return froze;
  }

  /** Melts the frost within `radius` cells of (x, y) (warm breath), all but
   * the cold edge. */
  melt(cx: number, cy: number, radius: number): void {
    const r2 = radius * radius;
    for (let y = Math.max(0, Math.floor(cy - radius)); y < Math.min(this.height - 1, cy + radius); y++) {
      for (let x = Math.max(0, Math.floor(cx - radius)); x < Math.min(this.width, cx + radius); x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 < r2) this.frozen[y * this.width + x] = 0;
      }
    }
    // The highest frost may have melted: find it again, overall and per column.
    this.columnTop.fill(this.height - 1);
    for (let i = this.frozen.length - 1; i >= 0; i--) {
      if (this.frozen[i] !== 0) this.columnTop[i % this.width] = Math.floor(i / this.width);
    }
    this.top = Math.min(...this.columnTop);
    this.hole = { x: cx, y: cy, r: radius };
    if (this.full) {
      for (let i = 0; i < this.walkers.length / 2; i++) this.respawn(i);
    }
  }
}
