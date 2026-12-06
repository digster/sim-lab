// What every Cloth algorithm shares: the cloth itself (a grid of particles
// joined by springs), the scenes, collisions with a ball and the floor,
// wind, and measurements. Each algorithm supplies only how the cloth moves
// in one step (its solver).
//
// The cloth is n × n particles over a square `size` metres across, total
// mass 1 kg. Three kinds of spring join them (Provot, 1995):
// - structural, to the next particle across and down: resist stretching;
// - shear, along the diagonals of each square: resist skewing;
// - bend, to the particle two along: resist folding (weakly).
// Positions are y up, in metres.

export const GRAVITY = -9.81;

export const STRUCTURAL = 0;
export const SHEAR = 1;
export const BEND = 2;

export interface Ball {
  centre: [number, number, number];
  radius: number;
}

export class Cloth {
  readonly n: number;
  readonly count: number;
  /** Positions, velocities and last step's positions, xyz per particle. */
  readonly x: Float32Array;
  readonly v: Float32Array;
  readonly prev: Float32Array;
  /** 1 / mass; 0 for pinned particles. */
  readonly invMass: Float32Array;
  readonly mass: number;
  /** Springs: end particles, rest length and kind. */
  readonly springA: Int32Array;
  readonly springB: Int32Array;
  readonly rest: Float32Array;
  readonly kind: Uint8Array;
  ball: Ball | null = null;
  floor = 0;
  /** Wind (m/s) blowing on the cloth's faces, or zero. */
  wind: [number, number, number] = [0, 0, 0];

  constructor(n: number, positions: (i: number, j: number) => [number, number, number], pinned: (i: number, j: number) => boolean) {
    this.n = n;
    this.count = n * n;
    this.x = new Float32Array(this.count * 3);
    this.v = new Float32Array(this.count * 3);
    this.prev = new Float32Array(this.count * 3);
    this.invMass = new Float32Array(this.count);
    this.mass = 1 / this.count;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const p = j * n + i;
        const [x, y, z] = positions(i, j);
        this.x.set([x, y, z], p * 3);
        this.prev.set([x, y, z], p * 3);
        this.invMass[p] = pinned(i, j) ? 0 : 1 / this.mass;
      }
    }
    const a: number[] = [];
    const b: number[] = [];
    const k: number[] = [];
    const add = (i0: number, j0: number, i1: number, j1: number, kind: number): void => {
      if (i1 < 0 || j1 < 0 || i1 >= n || j1 >= n) return;
      a.push(j0 * n + i0);
      b.push(j1 * n + i1);
      k.push(kind);
    };
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        add(i, j, i + 1, j, STRUCTURAL);
        add(i, j, i, j + 1, STRUCTURAL);
        add(i, j, i + 1, j + 1, SHEAR);
        add(i + 1, j, i, j + 1, SHEAR);
        add(i, j, i + 2, j, BEND);
        add(i, j, i, j + 2, BEND);
      }
    }
    this.springA = Int32Array.from(a);
    this.springB = Int32Array.from(b);
    this.kind = Uint8Array.from(k);
    this.rest = new Float32Array(a.length);
    for (let s = 0; s < a.length; s++) this.rest[s] = this.distance(a[s] as number, b[s] as number);
  }

  get springs(): number {
    return this.springA.length;
  }

  distance(p: number, q: number): number {
    const dx = this.x[p * 3]! - this.x[q * 3]!;
    const dy = this.x[p * 3 + 1]! - this.x[q * 3 + 1]!;
    const dz = this.x[p * 3 + 2]! - this.x[q * 3 + 2]!;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  /** The largest stretch of any structural spring, as a fraction (0.1 = 10%
   * longer than at rest). */
  maxStretch(): number {
    let worst = 0;
    for (let s = 0; s < this.springs; s++) {
      if (this.kind[s] !== STRUCTURAL) continue;
      worst = Math.max(worst, this.distance(this.springA[s]!, this.springB[s]!) / this.rest[s]! - 1);
    }
    return worst;
  }

  /** Whether every coordinate is a finite number. */
  finite(): boolean {
    for (let i = 0; i < this.x.length; i++) if (!Number.isFinite(this.x[i]!)) return false;
    return true;
  }

  /** Per-particle normals (central differences across the grid). */
  normals(out: Float32Array): void {
    const n = this.n;
    const x = this.x;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const l = j * n + Math.max(i - 1, 0);
        const r = j * n + Math.min(i + 1, n - 1);
        const d = Math.max(j - 1, 0) * n + i;
        const u = Math.min(j + 1, n - 1) * n + i;
        const ax = x[r * 3]! - x[l * 3]!;
        const ay = x[r * 3 + 1]! - x[l * 3 + 1]!;
        const az = x[r * 3 + 2]! - x[l * 3 + 2]!;
        const bx = x[u * 3]! - x[d * 3]!;
        const by = x[u * 3 + 1]! - x[d * 3 + 1]!;
        const bz = x[u * 3 + 2]! - x[d * 3 + 2]!;
        let nx = ay * bz - az * by;
        let ny = az * bx - ax * bz;
        let nz = ax * by - ay * bx;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len;
        ny /= len;
        nz /= len;
        const p = (j * n + i) * 3;
        out[p] = nx;
        out[p + 1] = ny;
        out[p + 2] = nz;
      }
    }
  }

  /** Forces other than springs, as accelerations: gravity, and wind pushing
   * on each particle's patch of cloth in proportion to how squarely the
   * relative wind meets it ((w − v)·n̂ n̂), as for a flat plate. */
  externalAcceleration(out: Float32Array, normals: Float32Array): void {
    const [wx, wy, wz] = this.wind;
    const windy = wx !== 0 || wy !== 0 || wz !== 0;
    const area = 4 / (this.n * this.n);
    for (let p = 0; p < this.count; p++) {
      let ax = 0;
      let ay = GRAVITY;
      let az = 0;
      if (windy) {
        const nx = normals[p * 3]!;
        const ny = normals[p * 3 + 1]!;
        const nz = normals[p * 3 + 2]!;
        const rx = wx - this.v[p * 3]!;
        const ry = wy - this.v[p * 3 + 1]!;
        const rz = wz - this.v[p * 3 + 2]!;
        const push = (rx * nx + ry * ny + rz * nz) * 0.6 * area / this.mass;
        ax += push * nx;
        ay += push * ny;
        az += push * nz;
      }
      out[p * 3] = ax;
      out[p * 3 + 1] = ay;
      out[p * 3 + 2] = az;
    }
  }

  /** Pushes particles out of the ball and above the floor, with a little
   * friction, and keeps `prev` and `v` in step with the correction. */
  collide(): void {
    const ball = this.ball;
    for (let p = 0; p < this.count; p++) {
      if (this.invMass[p] === 0) continue;
      const k = p * 3;
      if (ball) {
        const dx = this.x[k]! - ball.centre[0];
        const dy = this.x[k + 1]! - ball.centre[1];
        const dz = this.x[k + 2]! - ball.centre[2];
        const d = Math.hypot(dx, dy, dz);
        const r = ball.radius * 1.02;
        if (d < r && d > 0) {
          const s = r / d;
          this.x[k] = ball.centre[0] + dx * s;
          this.x[k + 1] = ball.centre[1] + dy * s;
          this.x[k + 2] = ball.centre[2] + dz * s;
          // Remove the velocity into the ball, and most of the sliding
          // (friction: cloth grips a ball; without it, the slightest
          // asymmetry lets the whole cloth slide off).
          const nx = dx / d;
          const ny = dy / d;
          const nz = dz / d;
          const vn = Math.min(this.v[k]! * nx + this.v[k + 1]! * ny + this.v[k + 2]! * nz, 0);
          this.v[k] = (this.v[k]! - vn * nx) * 0.5;
          this.v[k + 1] = (this.v[k + 1]! - vn * ny) * 0.5;
          this.v[k + 2] = (this.v[k + 2]! - vn * nz) * 0.5;
        }
      }
      const floor = this.floor + 0.01;
      if (this.x[k + 1]! < floor) {
        this.x[k + 1] = floor;
        if (this.v[k + 1]! < 0) this.v[k + 1] = 0;
        this.v[k] = this.v[k]! * 0.8;
        this.v[k + 2] = this.v[k + 2]! * 0.8;
      }
    }
  }
}

export type Scene = "Hanging from two corners" | "Draped over a ball" | "Flag in the wind";

/** A cloth of n × n particles set up for a scene. */
export function makeScene(scene: string, n: number): Cloth {
  const size = 2;
  const step = size / (n - 1);
  if (scene.startsWith("Draped")) {
    const cloth = new Cloth(n, (i, j) => [-1 + i * step, 2.0, -1 + j * step], () => false);
    cloth.ball = { centre: [0, 0.75, 0], radius: 0.7 };
    return cloth;
  }
  if (scene.startsWith("Flag")) {
    // Hanging from its left edge (a flagpole), in a wind blowing along it
    // (across the starting view), slightly towards the camera so it
    // catches the wind and starts to flutter.
    const cloth = new Cloth(n, (i, j) => [-1 + i * step * 0.9, 2.6 - j * step * 0.6, 0], (i) => i === 0);
    cloth.wind = [7, 0.4, 0.8];
    return cloth;
  }
  // Held at the two corners of one edge, starting flat (horizontal), so it
  // falls and swings.
  return new Cloth(n, (i, j) => [-1 + i * step, 2.4, -1 + j * step], (i, j) => j === 0 && (i === 0 || i === n - 1));
}

/** One step of a solver, `dt` seconds. */
export type Solver = (cloth: Cloth, dt: number, params: Record<string, number | boolean | string>, time: number) => void;

/** Wind that gusts: the scene's wind, varied slowly over time. */
export function gust(cloth: Cloth, base: [number, number, number], strength: number, time: number): void {
  const g = strength * (0.75 + 0.35 * Math.sin(time * 1.3) + 0.15 * Math.sin(time * 3.7 + 1));
  cloth.wind = [base[0] * g, base[1] * g, base[2] * g * (1 + 0.6 * Math.sin(time * 0.7))];
}
