// What every Soft Bodies algorithm shares: the body (a cube of particles,
// also split into tetrahedra), the floor, grabbing, and measurements. Each
// algorithm supplies only one step of its own.
//
// The cube is n × n × n particles, 0.8 m across, 1 kg in all, starting
// above the floor turned a little so it lands on an edge. Each cell of the
// lattice is split into six tetrahedra around its main diagonal (Kuhn's
// subdivision), which tile the cube with no gaps; their edges are the
// springs and distance constraints, their volumes what XPBD keeps.

export const GRAVITY = -9.81;
const WALL = 3.5;

export class Body {
  readonly n: number;
  readonly count: number;
  readonly x: Float32Array;
  readonly v: Float32Array;
  /** Rest positions (centred on the origin), for shape matching. */
  readonly rest: Float32Array;
  readonly invMass: Float32Array;
  readonly mass: number;
  /** Tetrahedra (4 particle indices each) and their rest volumes. */
  readonly tets: Int32Array;
  readonly restVolume: Float32Array;
  /** Unique edges of the tetrahedra (pairs) and their rest lengths. */
  readonly edges: Int32Array;
  readonly restLength: Float32Array;
  /** The cube's surface, as triangles (for drawing). */
  readonly surface: Uint32Array;
  floor = 0;
  /** A plate pressing down from above (for tests and the squash preset). */
  ceiling = Infinity;
  /** The particle being dragged, and where to (or −1). */
  grabbed = -1;
  grabTarget: [number, number, number] = [0, 0, 0];

  constructor(n: number) {
    this.n = n;
    this.count = n * n * n;
    this.x = new Float32Array(this.count * 3);
    this.v = new Float32Array(this.count * 3);
    this.rest = new Float32Array(this.count * 3);
    this.invMass = new Float32Array(this.count);
    this.mass = 1 / this.count;
    const size = 0.8;
    const spacing = size / (n - 1);
    // A small turn about z and x, so it lands on an edge and tumbles.
    const a = 0.25;
    const b = 0.12;
    const index = (i: number, j: number, k: number): number => (k * n + j) * n + i;
    for (let k = 0; k < n; k++) {
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const p = index(i, j, k);
          const rx = i * spacing - size / 2;
          const ry = j * spacing - size / 2;
          const rz = k * spacing - size / 2;
          this.rest.set([rx, ry, rz], p * 3);
          // Rotate: first about z by a, then about x by b.
          const x1 = rx * Math.cos(a) - ry * Math.sin(a);
          const y1 = rx * Math.sin(a) + ry * Math.cos(a);
          const y2 = y1 * Math.cos(b) - rz * Math.sin(b);
          const z2 = y1 * Math.sin(b) + rz * Math.cos(b);
          this.x.set([x1, y2 + 1.6, z2], p * 3);
          this.invMass[p] = 1 / this.mass;
        }
      }
    }
    // Six tetrahedra per cell, around the diagonal from corner 0 to 7
    // (corner bits: x = 1, y = 2, z = 4).
    const kuhn = [
      [0, 1, 3, 7],
      [0, 1, 5, 7],
      [0, 2, 3, 7],
      [0, 2, 6, 7],
      [0, 4, 5, 7],
      [0, 4, 6, 7],
    ];
    const tets: number[] = [];
    for (let k = 0; k < n - 1; k++) {
      for (let j = 0; j < n - 1; j++) {
        for (let i = 0; i < n - 1; i++) {
          const corner = (c: number): number => index(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1));
          for (const t of kuhn) tets.push(...t.map(corner));
        }
      }
    }
    this.tets = Int32Array.from(tets);
    this.restVolume = new Float32Array(this.tets.length / 4);
    for (let t = 0; t < this.restVolume.length; t++) {
      let v = this.tetVolume(t, this.rest);
      if (v < 0) {
        // Orient every tetrahedron positively.
        const s = this.tets[t * 4 + 2]!;
        this.tets[t * 4 + 2] = this.tets[t * 4 + 3]!;
        this.tets[t * 4 + 3] = s;
        v = -v;
      }
      this.restVolume[t] = v;
    }
    const seen = new Set<number>();
    const edges: number[] = [];
    for (let t = 0; t < this.restVolume.length; t++) {
      for (let a0 = 0; a0 < 4; a0++) {
        for (let b0 = a0 + 1; b0 < 4; b0++) {
          const p = this.tets[t * 4 + a0]!;
          const q = this.tets[t * 4 + b0]!;
          const key = Math.min(p, q) * this.count + Math.max(p, q);
          if (seen.has(key)) continue;
          seen.add(key);
          edges.push(p, q);
        }
      }
    }
    this.edges = Int32Array.from(edges);
    this.restLength = new Float32Array(edges.length / 2);
    for (let e = 0; e < this.restLength.length; e++) {
      this.restLength[e] = dist(this.rest, this.edges[e * 2]!, this.edges[e * 2 + 1]!);
    }
    // The six faces of the cube, two triangles per lattice square, wound
    // outwards.
    const tri: number[] = [];
    const quad = (a0: number, b0: number, c0: number, d0: number): void => {
      tri.push(a0, b0, c0, a0, c0, d0);
    };
    for (let u = 0; u < n - 1; u++) {
      for (let w = 0; w < n - 1; w++) {
        const m = n - 1;
        quad(index(u, w, 0), index(u, w + 1, 0), index(u + 1, w + 1, 0), index(u + 1, w, 0));
        quad(index(u, w, m), index(u + 1, w, m), index(u + 1, w + 1, m), index(u, w + 1, m));
        quad(index(u, 0, w), index(u + 1, 0, w), index(u + 1, 0, w + 1), index(u, 0, w + 1));
        quad(index(u, m, w), index(u, m, w + 1), index(u + 1, m, w + 1), index(u + 1, m, w));
        quad(index(0, u, w), index(0, u, w + 1), index(0, u + 1, w + 1), index(0, u + 1, w));
        quad(index(m, u, w), index(m, u + 1, w), index(m, u + 1, w + 1), index(m, u, w + 1));
      }
    }
    this.surface = Uint32Array.from(tri);
  }

  /** Signed volume of tetrahedron t with positions `p`. */
  tetVolume(t: number, p: Float32Array = this.x): number {
    const a = this.tets[t * 4]! * 3;
    const b = this.tets[t * 4 + 1]! * 3;
    const c = this.tets[t * 4 + 2]! * 3;
    const d = this.tets[t * 4 + 3]! * 3;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!;
    const vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const wx = p[d]! - p[a]!, wy = p[d + 1]! - p[a + 1]!, wz = p[d + 2]! - p[a + 2]!;
    return (ux * (vy * wz - vz * wy) - uy * (vx * wz - vz * wx) + uz * (vx * wy - vy * wx)) / 6;
  }

  /** Total volume now, as a fraction of the rest volume. */
  volumeRatio(): number {
    let now = 0;
    let rest = 0;
    for (let t = 0; t < this.restVolume.length; t++) {
      now += this.tetVolume(t);
      rest += this.restVolume[t]!;
    }
    return now / rest;
  }

  /** How many tetrahedra are inside out (negative volume). */
  inverted(): number {
    let count = 0;
    for (let t = 0; t < this.restVolume.length; t++) if (this.tetVolume(t) < 0) count++;
    return count;
  }

  finite(): boolean {
    for (let i = 0; i < this.x.length; i++) if (!Number.isFinite(this.x[i]!)) return false;
    return true;
  }

  /** Keeps particles above the floor (with friction), inside the walls and
   * below the ceiling, if there is one, and moves the grabbed
   * particle to its target (its velocity following, so it can be thrown). */
  constrain(h: number): void {
    for (let p = 0; p < this.count; p++) {
      const k = p * 3;
      if (this.x[k + 1]! < this.floor) {
        this.x[k + 1] = this.floor;
        if (this.v[k + 1]! < 0) this.v[k + 1] = 0;
        this.v[k] = this.v[k]! * 0.85;
        this.v[k + 2] = this.v[k + 2]! * 0.85;
      }
      // Walls 3.5 m out, so a throw stays on stage.
      for (const c of [0, 2]) {
        if (Math.abs(this.x[k + c]!) > WALL) {
          this.x[k + c] = Math.sign(this.x[k + c]!) * WALL;
          if (this.v[k + c]! * this.x[k + c]! > 0) this.v[k + c] = -this.v[k + c]! * 0.3;
        }
      }
      if (this.x[k + 1]! > this.ceiling) {
        this.x[k + 1] = this.ceiling;
        if (this.v[k + 1]! > 0) this.v[k + 1] = 0;
      }
    }
    if (this.grabbed >= 0) {
      const k = this.grabbed * 3;
      // Ease towards the pointer with a time constant of 30 ms, whatever
      // the step, and at most 5 m/s. (Easing half-way every substep turned
      // each pointer move into a spike of nearly 20 m/s, and a throw sent
      // the cube out of sight.)
      const ease = 1 - Math.exp(-h / 0.03);
      for (let c = 0; c < 3; c++) {
        const step = (this.grabTarget[c]! - this.x[k + c]!) * ease;
        const limited = Math.max(-5 * h, Math.min(5 * h, step));
        this.v[k + c] = limited / h;
        this.x[k + c] = this.x[k + c]! + limited;
      }
    }
  }
}

function dist(p: Float32Array, a: number, b: number): number {
  return Math.hypot(p[a * 3]! - p[b * 3]!, p[a * 3 + 1]! - p[b * 3 + 1]!, p[a * 3 + 2]! - p[b * 3 + 2]!);
}

/** One step of a solver, `dt` seconds. */
export type Solver = (body: Body, dt: number, params: Record<string, number | boolean | string>) => void;
