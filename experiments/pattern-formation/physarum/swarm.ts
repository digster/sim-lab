// The Physarum model (Jeff Jones, 2010): agents on a trail map.
//
// Each agent has a position and a heading. Every step it:
//   1. senses the trail at three points ahead: straight on, and turned
//      left and right by the sensor angle, at the sensor distance;
//   2. turns towards the strongest (randomly if the two sides tie and beat
//      the middle), by the turn angle;
//   3. steps forward one cell and deposits trail where it lands.
// Then the whole trail map diffuses (a 3×3 blur) and decays. Agents follow
// trail and make more of it where they go: positive feedback that builds
// paths, while decay prunes the ones not used. The map wraps around (a
// torus): with walls, agents pile up against them.

/** The model's tunable numbers, in cells and radians. */
export interface SwarmParams {
  sensorAngle: number;
  sensorDistance: number;
  turnAngle: number;
  decay: number;
}

export type Start = "Disc" | "Ring" | "Random";

const DEPOSIT = 5;
const STEP = 1;

export class Swarm {
  readonly width: number;
  readonly height: number;
  /** Trail concentration per cell, row by row. */
  trail: Float32Array;
  private next: Float32Array;
  private x: Float32Array;
  private y: Float32Array;
  private heading: Float32Array;

  constructor(width: number, height: number, count: number, start: Start) {
    this.width = width;
    this.height = height;
    this.trail = new Float32Array(width * height);
    this.next = new Float32Array(width * height);
    this.x = new Float32Array(count);
    this.y = new Float32Array(count);
    this.heading = new Float32Array(count);
    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.min(width, height) * 0.35;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      if (start === "Random") {
        this.x[i] = Math.random() * width;
        this.y[i] = Math.random() * height;
        this.heading[i] = angle;
      } else if (start === "Ring") {
        // On a circle, facing inwards.
        this.x[i] = cx + Math.cos(angle) * radius;
        this.y[i] = cy + Math.sin(angle) * radius;
        this.heading[i] = angle + Math.PI;
      } else {
        // Filling a disc, facing outwards.
        const r = Math.sqrt(Math.random()) * radius * 0.5;
        this.x[i] = cx + Math.cos(angle) * r;
        this.y[i] = cy + Math.sin(angle) * r;
        this.heading[i] = angle;
      }
    }
  }

  get count(): number {
    return this.x.length;
  }

  /** Wraps a coordinate onto 0..size. */
  private static wrap(v: number, size: number): number {
    return ((v % size) + size) % size;
  }

  private sense(x: number, y: number, angle: number, distance: number): number {
    const sx = Math.floor(Swarm.wrap(x + Math.cos(angle) * distance, this.width));
    const sy = Math.floor(Swarm.wrap(y + Math.sin(angle) * distance, this.height));
    return this.trail[sy * this.width + sx] ?? 0;
  }

  /** Moves every agent once, then diffuses and decays the trail. */
  step(p: SwarmParams): void {
    const { width, height, trail } = this;
    for (let i = 0; i < this.count; i++) {
      const x = this.x[i] ?? 0;
      const y = this.y[i] ?? 0;
      let h = this.heading[i] ?? 0;
      const front = this.sense(x, y, h, p.sensorDistance);
      const left = this.sense(x, y, h - p.sensorAngle, p.sensorDistance);
      const right = this.sense(x, y, h + p.sensorAngle, p.sensorDistance);
      if (front >= left && front >= right) {
        // Keep going.
      } else if (left > front && right > front) {
        h += Math.random() < 0.5 ? -p.turnAngle : p.turnAngle;
      } else if (left > right) {
        h -= p.turnAngle;
      } else {
        h += p.turnAngle;
      }
      const nx = Swarm.wrap(x + Math.cos(h) * STEP, width);
      const ny = Swarm.wrap(y + Math.sin(h) * STEP, height);
      this.x[i] = nx;
      this.y[i] = ny;
      this.heading[i] = h;
      const cell = Math.floor(ny) * width + Math.floor(nx);
      trail[cell] = (trail[cell] ?? 0) + DEPOSIT;
    }
    this.diffuse(p.decay);
  }

  /** A 3×3 mean blur, wrapping at the edges, then decay. */
  private diffuse(decay: number): void {
    const { width, height, trail, next } = this;
    const keep = 1 - decay;
    for (let y = 0; y < height; y++) {
      const up = ((y + height - 1) % height) * width;
      const row = y * width;
      const down = ((y + 1) % height) * width;
      for (let x = 0; x < width; x++) {
        const l = (x + width - 1) % width;
        const r = (x + 1) % width;
        const sum =
          (trail[up + l] ?? 0) + (trail[up + x] ?? 0) + (trail[up + r] ?? 0) +
          (trail[row + l] ?? 0) + (trail[row + x] ?? 0) + (trail[row + r] ?? 0) +
          (trail[down + l] ?? 0) + (trail[down + x] ?? 0) + (trail[down + r] ?? 0);
        next[row + x] = (sum / 9) * keep;
      }
    }
    this.next = trail;
    this.trail = next;
  }

  /** Adds trail ("food") in a disc, which attracts agents. */
  feed(cx: number, cy: number, radius: number, amount: number): void {
    const r2 = radius * radius;
    for (let y = Math.max(0, Math.floor(cy - radius)); y < Math.min(this.height, cy + radius); y++) {
      for (let x = Math.max(0, Math.floor(cx - radius)); x < Math.min(this.width, cx + radius); x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 < r2) {
          const cell = y * this.width + x;
          this.trail[cell] = (this.trail[cell] ?? 0) + amount;
        }
      }
    }
  }
}
