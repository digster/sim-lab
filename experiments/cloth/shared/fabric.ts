// Cloth of any shape: a mesh of triangles that can be cut, sewn and worn. (The
// four algorithms that compare ways of moving cloth use the plain square in
// `cloth.ts`; the three that compare what cloth must *do* use this.)
//
// It moves by XPBD with small steps (see ../xpbd): every edge keeps its length,
// and the corners across from each other over an edge keep their distance, which
// resists bending. How long an edge should be is measured on the cloth lying
// flat, as it came off the bolt: `flat` holds every corner's place there.

export interface Capsule {
  /** Its two ends now, and how far each moves in the present small step. A ball has both ends in one place. */
  a: [number, number, number];
  b: [number, number, number];
  da: [number, number, number];
  db: [number, number, number];
  r: number;
  /** Turning about its own middle, per small step (an axis times an angle): a spinning ball carries cloth along. */
  spin: [number, number, number];
}
export const capsule = (a: [number, number, number], b: [number, number, number], r: number): Capsule => ({ a: [...a], b: [...b], da: [0, 0, 0], db: [0, 0, 0], r, spin: [0, 0, 0] });

export interface Setting {
  gravity: number;
  steps: number;
  /** How much edges give (m/N, the inverse of stiffness), and folds. */
  stretch: number;
  bend: number;
  /** Air: how quickly motion dies away (1/s). */
  drag: number;
  friction: number;
  /** Whether cloth meets itself, and how thick it is (m). */
  itself: boolean;
  thickness: number;
  floor: number;
  wind: [number, number, number];
}
export const SETTING: Setting = { gravity: -9.81, steps: 14, stretch: 2e-6, bend: 6e-3, drag: 0.35, friction: 0.35, itself: true, thickness: 0.02, floor: 0, wind: [0, 0, 0] };

/** Small steps between two looks round for what might touch. */
const WATCH = 5;

export class Fabric {
  /** Corners in use, and room for more: tearing makes new ones. */
  count: number;
  readonly most: number;
  readonly x: Float32Array<ArrayBuffer>;
  readonly v: Float32Array<ArrayBuffer>;
  readonly before: Float32Array<ArrayBuffer>;
  /** One over the mass; 0 for a corner that is held. */
  readonly w: Float32Array<ArrayBuffer>;
  readonly held: Uint8Array<ArrayBuffer>;
  /** Place on the flat cloth (m); pieces cut separately lie apart. */
  readonly flat: Float32Array<ArrayBuffer>;
  triangles: Int32Array<ArrayBuffer>;
  /** Pairs with a rest length: edges, then pairs across a fold. */
  edges: Int32Array<ArrayBuffer> = new Int32Array(0);
  length: Float32Array<ArrayBuffer> = new Float32Array(0);
  folds: Int32Array<ArrayBuffer> = new Int32Array(0);
  across: Float32Array<ArrayBuffer> = new Float32Array(0);
  /** Pairs sewn together. */
  seams: Int32Array<ArrayBuffer> = new Int32Array(0);
  /** How near a seam's two sides are pulled: from where they lie to 0 as they are sewn. */
  gap: Float32Array<ArrayBuffer> = new Float32Array(0);
  density = 0.2; // kg per square metre: light cotton
  capsules: Capsule[] = [];
  tears = 0;
  /** Pairs of corners pushed apart in the last small step. */
  touching = 0;
  private near: Int32Array<ArrayBuffer> = new Int32Array(1 << 16);
  private nearCount = 0;
  private bodies: Int32Array<ArrayBuffer> = new Int32Array(1 << 14);
  private bodiesCount = 0;

  constructor(places: number[], flat: number[], triangles: number[], room = 1.6) {
    this.count = places.length / 3;
    this.most = Math.ceil(this.count * room);
    this.x = new Float32Array(this.most * 3);
    this.x.set(places);
    this.before = this.x.slice();
    this.v = new Float32Array(this.most * 3);
    this.w = new Float32Array(this.most);
    this.held = new Uint8Array(this.most);
    this.flat = new Float32Array(this.most * 2);
    this.flat.set(flat);
    this.triangles = Int32Array.from(triangles);
    this.link();
  }
  sew(pairs: number[]): void {
    this.seams = Int32Array.from(pairs);
    this.gap = new Float32Array(pairs.length / 2);
    for (let s = 0; s < this.gap.length; s++) this.gap[s] = this.apart(pairs[2 * s]!, pairs[2 * s + 1]!);
    // Close to a seam the two sides must be let near each other.
    this.selvedge = new Uint8Array(this.most);
    for (const p of pairs) this.selvedge[p] = 1;
    for (let k = 0; k < 2; k++) {
      const was = this.selvedge.slice();
      for (let e = 0; e < this.edges.length; e += 2) if (was[this.edges[e]!] || was[this.edges[e + 1]!]) this.selvedge[this.edges[e]!] = this.selvedge[this.edges[e + 1]!] = 1;
    }
  }
  private selvedge: Uint8Array<ArrayBuffer> = new Uint8Array(0);
  /** Ends the sewing: each pair of a seam becomes one corner, and the cloth runs on across the seam. */
  join(): void {
    const to = Int32Array.from({ length: this.count }, (_, p) => p);
    for (let s = 0; s < this.seams.length; s += 2) {
      const [p, q] = [this.seams[s]!, this.seams[s + 1]!];
      to[q] = p;
      for (let e = 0; e < 3; e++) this.x[3 * p + e] = 0.5 * (this.x[3 * p + e]! + this.x[3 * q + e]!);
      if (this.w[p]! > 0 && this.w[q]! > 0) this.w[p] = 1 / (1 / this.w[p]! + 1 / this.w[q]!);
    }
    // Lengths were measured on the bolt and stay; only the names of the corners change.
    for (const list of [this.triangles, this.edges, this.folds]) for (let i = 0; i < list.length; i++) list[i] = to[list[i]!]!;
    // And folds across the seam: none on the bolt, so the seam bends freely, as a seam does not quite.
    this.seams = new Int32Array(0);
    this.gap = new Float32Array(0);
    this.selvedge = new Uint8Array(0);
    // The corners given up lie where their partners are, and weigh nothing.
    this.gone = to.map((p, q) => (p === q ? -1 : p));
    this.gone.forEach((p, q) => {
      if (p >= 0) this.w[q] = 0;
    });
  }
  /** After `join`: for a corner given up, its partner; else -1. */
  gone: Int32Array<ArrayBuffer> = new Int32Array(0);
  apart(p: number, q: number): number {
    const { x } = this;
    const [dx, dy, dz] = [x[3 * p]! - x[3 * q]!, x[3 * p + 1]! - x[3 * q + 1]!, x[3 * p + 2]! - x[3 * q + 2]!];
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  private onBolt(p: number, q: number): number {
    const { flat } = this;
    const dx = flat[2 * p]! - flat[2 * q]!;
    const dy = flat[2 * p + 1]! - flat[2 * q + 1]!;
    return Math.sqrt(dx * dx + dy * dy);
  }
  /** Works out edges, folds and masses from the triangles: at the start, and after every cut. */
  link(): void {
    const { triangles: t } = this;
    const found = new Map<number, number>();
    const edges: number[] = [];
    const folds: number[] = [];
    const mass = new Float32Array(this.count);
    for (let i = 0; i < t.length; i += 3) {
      const [a, b, c] = [t[i]!, t[i + 1]!, t[i + 2]!];
      const f = this.flat;
      const area = 0.5 * Math.abs((f[2 * b]! - f[2 * a]!) * (f[2 * c + 1]! - f[2 * a + 1]!) - (f[2 * b + 1]! - f[2 * a + 1]!) * (f[2 * c]! - f[2 * a]!));
      for (const p of [a, b, c]) mass[p]! += (area * this.density) / 3;
      for (const [p, q, r] of [[a, b, c], [b, c, a], [c, a, b]] as const) {
        const key = Math.min(p, q) * 1048576 + Math.max(p, q);
        const other = found.get(key);
        if (other === undefined) {
          found.set(key, r);
          edges.push(p, q);
        } else folds.push(other, r);
      }
    }
    this.edges = Int32Array.from(edges);
    this.folds = Int32Array.from(folds);
    this.length = Float32Array.from({ length: edges.length / 2 }, (_, i) => this.onBolt(edges[2 * i]!, edges[2 * i + 1]!));
    this.across = Float32Array.from({ length: folds.length / 2 }, (_, i) => this.onBolt(folds[2 * i]!, folds[2 * i + 1]!));
    for (let p = 0; p < this.count; p++) this.w[p] = this.held[p] ? 0 : mass[p]! > 0 ? 1 / mass[p]! : 0;
  }
  hold(p: number, yes = true): void {
    this.held[p] = yes ? 1 : 0;
  }

  // ------------------------------------------------------------ moving

  /** Moves on by `dt` seconds. `pose(share)` sets held corners and capsules for a moment within it (0 to 1). */
  step(dt: number, s: Setting, pose?: (share: number) => void): void {
    const h = dt / s.steps;
    // No corner may go further in a small step than it could be caught again: less than half the cloth's thickness.
    const fastest = s.itself ? (0.42 * s.thickness) / h : 40;
    const { x, v, before, w } = this;
    const wind = s.wind[0] !== 0 || s.wind[1] !== 0 || s.wind[2] !== 0;
    if (wind) this.blow(dt, s.wind);
    const slow = Math.exp(-s.drag * h);
    for (let k = 0; k < s.steps; k++) {
      this.touching = 0;
      if (k % WATCH === 0) {
        // How far anything can get before the next look round says which pairs need to be watched.
        let speed = 0;
        for (let i = 0; i < 3 * this.count; i++) speed = Math.max(speed, Math.abs(v[i]!));
        const reach = Math.min(fastest, 1.2 * speed + 0.3) * h * WATCH;
        if (s.itself) this.meet(s.thickness + Math.min(1.2 * reach, 1.5 * s.thickness));
        this.approach(reach);
      }
      const old = this.capsules.map((c) => [...c.a, ...c.b]);
      for (let p = 0; p < this.count; p++) {
        const i = 3 * p;
        if (w[p] === 0) {
          before[i] = x[i]!;
          before[i + 1] = x[i + 1]!;
          before[i + 2] = x[i + 2]!;
          continue;
        }
        v[i + 1]! += s.gravity * h;
        const speed = Math.sqrt(v[i]! * v[i]! + v[i + 1]! * v[i + 1]! + v[i + 2]! * v[i + 2]!);
        const f = slow * (speed > fastest ? fastest / speed : 1);
        v[i]! *= f;
        v[i + 1]! *= f;
        v[i + 2]! *= f;
        before[i] = x[i]!;
        before[i + 1] = x[i + 1]!;
        before[i + 2] = x[i + 2]!;
        x[i]! += v[i]! * h;
        x[i + 1]! += v[i + 1]! * h;
        x[i + 2]! += v[i + 2]! * h;
      }
      pose?.((k + 1) / s.steps);
      this.capsules.forEach((c, i) => {
        for (let q = 0; q < 3; q++) {
          c.da[q] = c.a[q]! - old[i]![q]!;
          c.db[q] = c.b[q]! - old[i]![3 + q]!;
        }
      });
      this.pull(this.edges, this.length, s.stretch / (h * h), k % 2 === 1);
      this.pull(this.folds, this.across, s.bend / (h * h), k % 2 === 1);
      if (this.seams.length) this.pull(this.seams, this.gap, 1e-7 / (h * h), false);
      if (s.itself) this.part(s.thickness, s.friction);
      this.rest(s);
      const n = 3 * this.count;
      for (let i = 0; i < n; i++) v[i] = (x[i]! - before[i]!) / h;
    }
    if (this.gone.length > 0) this.gone.forEach((p, q) => {
      if (p >= 0) for (let e = 0; e < 3; e++) x[3 * q + e] = x[3 * p + e]!;
    });
  }
  // The loops below run a hundred thousand times a frame, and are written out plainly: taking several numbers from a
  // list at once (`const [a, b] = …`) makes them several times slower.

  /** One pass over pairs, each brought nearer the distance it should have. */
  private pull(pairs: Int32Array, rest: Float32Array, give: number, backwards: boolean): void {
    const { x, w } = this;
    const n = rest.length;
    for (let j = 0; j < n; j++) {
      const s = backwards ? n - 1 - j : j;
      const p = pairs[2 * s]!;
      const q = pairs[2 * s + 1]!;
      const both = w[p]! + w[q]!;
      if (both === 0) continue;
      const i = 3 * p;
      const k = 3 * q;
      const dx = x[i]! - x[k]!;
      const dy = x[i + 1]! - x[k + 1]!;
      const dz = x[i + 2]! - x[k + 2]!;
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (l < 1e-9) continue;
      const f = -(l - rest[s]!) / (l * (both + give));
      const a = f * w[p]!;
      const b = f * w[q]!;
      x[i]! += a * dx;
      x[i + 1]! += a * dy;
      x[i + 2]! += a * dz;
      x[k]! -= b * dx;
      x[k + 1]! -= b * dy;
      x[k + 2]! -= b * dz;
    }
  }
  /** Air pushing on every triangle by how squarely it meets it. */
  private blow(dt: number, wind: readonly [number, number, number]): void {
    const { triangles: t, x, v, w } = this;
    for (let i = 0; i < t.length; i += 3) {
      const [a, b, c] = [3 * t[i]!, 3 * t[i + 1]!, 3 * t[i + 2]!];
      const [ux, uy, uz] = [x[b]! - x[a]!, x[b + 1]! - x[a + 1]!, x[b + 2]! - x[a + 2]!];
      const [vx, vy, vz] = [x[c]! - x[a]!, x[c + 1]! - x[a + 1]!, x[c + 2]! - x[a + 2]!];
      const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      const third = 1 / 3;
      const meets = (wind[0] - third * (v[a]! + v[b]! + v[c]!)) * nx + (wind[1] - third * (v[a + 1]! + v[b + 1]! + v[c + 1]!)) * ny + (wind[2] - third * (v[a + 2]! + v[b + 2]! + v[c + 2]!)) * nz;
      // Half the area is l / 2; air of 1.2 kg/m³; a flat plate's drag; shared by three corners.
      const f = (0.6 * Math.min(Math.abs(meets / l), 20) * (meets / l) * dt) / 6;
      for (const p of [a, b, c]) {
        const g = f * w[p / 3]!;
        v[p]! += g * nx;
        v[p + 1]! += g * ny;
        v[p + 2]! += g * nz;
      }
    }
  }

  // ------------------------------------------------------------ cloth against cloth

  /**
   * Finds all pairs of corners that could touch soon, by way of a grid: only
   * corners in the same cell and in half of the cells round it need be asked
   * about, since the other half ask about this one.
   */
  private meet(within: number): void {
    const { x, start, fill, cells } = this;
    const n = this.count;
    const size = 1 << 14;
    if (this.items.length < n) this.items = new Int32Array(this.most);
    const items = this.items;
    if (cells.length < 4 * n) return void ((this.cells = new Int32Array(4 * this.most)), this.meet(within));
    const one = 1 / within;
    start.fill(0);
    for (let p = 0; p < n; p++) {
      const i = Math.floor(x[3 * p]! * one);
      const j = Math.floor(x[3 * p + 1]! * one);
      const k = Math.floor(x[3 * p + 2]! * one);
      const b = ((i * 92837111) ^ (j * 689287499) ^ (k * 283923481)) & (size - 1);
      cells[4 * p] = i;
      cells[4 * p + 1] = j;
      cells[4 * p + 2] = k;
      cells[4 * p + 3] = b;
      start[b + 1]!++;
    }
    for (let i = 0; i < size; i++) start[i + 1]! += start[i]!;
    fill.set(start.subarray(0, size));
    for (let p = 0; p < n; p++) items[fill[cells[4 * p + 3]!]!++] = p;
    this.nearCount = 0;
    const w2 = within * within;
    const [sewing, joined] = [this.selvedge.length > 0, this.gone.length > 0];
    for (let p = 0; p < n; p++) {
      if (joined && this.gone[p]! >= 0) continue;
      const px = x[3 * p]!;
      const py = x[3 * p + 1]!;
      const pz = x[3 * p + 2]!;
      for (let c = 0; c < 14; c++) {
        // The 13 cells that come after this one, counting along x, then y, then z; and the cell itself.
        const i = cells[4 * p]! + ((c + 13) % 3) - 1;
        const j = cells[4 * p + 1]! + (Math.floor((c + 13) / 3) % 3) - 1;
        const k = cells[4 * p + 2]! + Math.floor((c + 13) / 9) - 1;
        const b = ((i * 92837111) ^ (j * 689287499) ^ (k * 283923481)) & (size - 1);
        for (let e = start[b]!; e < start[b + 1]!; e++) {
          const q = items[e]!;
          // Other cells may share the bucket.
          if (cells[4 * q] !== i || cells[4 * q + 1] !== j || cells[4 * q + 2] !== k || (c === 0 && q <= p)) continue;
          const dx = x[3 * q]! - px;
          const dy = x[3 * q + 1]! - py;
          const dz = x[3 * q + 2]! - pz;
          if (dx * dx + dy * dy + dz * dz > w2) continue;
          if (sewing && this.selvedge[p] === 1 && this.selvedge[q] === 1) continue;
          if (joined && this.gone[q]! >= 0) continue;
          if (2 * this.nearCount + 2 > this.near.length) {
            const more = new Int32Array(this.near.length * 2);
            more.set(this.near);
            this.near = more;
          }
          this.near[2 * this.nearCount] = p;
          this.near[2 * this.nearCount++ + 1] = q;
        }
      }
    }
  }
  private readonly start = new Int32Array((1 << 14) + 1);
  private readonly fill = new Int32Array(1 << 14);
  private cells: Int32Array<ArrayBuffer> = new Int32Array(0);
  private items: Int32Array<ArrayBuffer> = new Int32Array(0);

  /** Pushes apart corners nearer than the cloth is thick; those that lie nearer on the flat cloth, to that. */
  private part(thick: number, friction: number): void {
    const { near, x, before, w } = this;
    for (let s = 0; s < this.nearCount; s++) {
      const p = near[2 * s]!;
      const q = near[2 * s + 1]!;
      const i = 3 * p;
      const k = 3 * q;
      const dx = x[k]! - x[i]!;
      const dy = x[k + 1]! - x[i + 1]!;
      const dz = x[k + 2]! - x[i + 2]!;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= thick * thick || d2 < 1e-14) continue;
      const least = Math.min(thick, this.onBolt(p, q));
      if (d2 >= least * least) continue;
      const both = w[p]! + w[q]!;
      if (both === 0) continue;
      this.touching++;
      const d = Math.sqrt(d2);
      const f = (least - d) / d / both;
      const a = f * w[p]!;
      const b = f * w[q]!;
      x[i]! -= a * dx;
      x[i + 1]! -= a * dy;
      x[i + 2]! -= a * dz;
      x[k]! += b * dx;
      x[k + 1]! += b * dy;
      x[k + 2]! += b * dz;
      // Cloth rubs on cloth: both go a little more the same way.
      if (w[p] === 0 || w[q] === 0) continue;
      for (let e = 0; e < 3; e++) {
        const slip = 0.5 * friction * (x[k + e]! - before[k + e]! - x[i + e]! + before[i + e]!);
        x[i + e]! += slip;
        x[k + e]! -= slip;
      }
    }
  }

  // ------------------------------------------------------------ cloth against things

  /** Notes which corners are near which capsule, for the whole step. */
  private approach(margin: number): void {
    const { x } = this;
    this.bodiesCount = 0;
    this.capsules.forEach((c, m) => {
      const [ex, ey, ez] = [c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]];
      const l2 = ex * ex + ey * ey + ez * ez;
      const [ax, ay, az] = c.a;
      const far = (c.r + margin + 0.05) ** 2;
      for (let p = 0; p < this.count; p++) {
        const dx = x[3 * p]! - ax;
        const dy = x[3 * p + 1]! - ay;
        const dz = x[3 * p + 2]! - az;
        const t = l2 > 0 ? Math.min(1, Math.max(0, (dx * ex + dy * ey + dz * ez) / l2)) : 0;
        if ((dx - ex * t) ** 2 + (dy - ey * t) ** 2 + (dz - ez * t) ** 2 > far) continue;
        if (2 * this.bodiesCount + 2 > this.bodies.length) {
          const more = new Int32Array(this.bodies.length * 2);
          more.set(this.bodies);
          this.bodies = more;
        }
        this.bodies[2 * this.bodiesCount] = p;
        this.bodies[2 * this.bodiesCount++ + 1] = m;
      }
    });
  }
  /** Out of the capsules and up from the floor, held back by friction from sliding along them. */
  private rest(s: Setting): void {
    const { x, before, w, bodies } = this;
    const skin = 0.006 + (s.itself ? 0.3 * s.thickness : 0);
    for (let e = 0; e < this.bodiesCount; e++) {
      const p = bodies[2 * e]!;
      if (w[p] === 0) continue;
      const c = this.capsules[bodies[2 * e + 1]!]!;
      const i = 3 * p;
      const a = c.a;
      const b = c.b;
      const ex = b[0] - a[0];
      const ey = b[1] - a[1];
      const ez = b[2] - a[2];
      const l2 = ex * ex + ey * ey + ez * ez;
      let dx = x[i]! - a[0];
      let dy = x[i + 1]! - a[1];
      let dz = x[i + 2]! - a[2];
      const t = l2 > 0 ? Math.min(1, Math.max(0, (dx * ex + dy * ey + dz * ez) / l2)) : 0;
      dx -= ex * t;
      dy -= ey * t;
      dz -= ez * t;
      const d2 = dx * dx + dy * dy + dz * dz;
      const r = c.r + skin;
      if (d2 >= r * r || d2 < 1e-12) continue;
      const d = Math.sqrt(d2);
      const deep = r - d;
      const nx = dx / d;
      const ny = dy / d;
      const nz = dz / d;
      x[i]! += nx * deep;
      x[i + 1]! += ny * deep;
      x[i + 2]! += nz * deep;
      // How the thing's skin moved there, and how the corner moved against it.
      const sx = c.spin[0];
      const sy = c.spin[1];
      const sz = c.spin[2];
      const cx = c.da[0] * (1 - t) + c.db[0] * t + (sy * nz - sz * ny) * c.r;
      const cy = c.da[1] * (1 - t) + c.db[1] * t + (sz * nx - sx * nz) * c.r;
      const cz = c.da[2] * (1 - t) + c.db[2] * t + (sx * ny - sy * nx) * c.r;
      let mx = x[i]! - before[i]! - cx;
      let my = x[i + 1]! - before[i + 1]! - cy;
      let mz = x[i + 2]! - before[i + 2]! - cz;
      const along = mx * nx + my * ny + mz * nz;
      mx -= along * nx;
      my -= along * ny;
      mz -= along * nz;
      const slides = Math.sqrt(mx * mx + my * my + mz * mz);
      // Coulomb: as long as the slide is less than friction times the push, it sticks. (The push in one small step is
      // far less than what tugs at the corner in it; ten times makes 0.35 behave as cotton on wood does.)
      const f = slides < 1e-12 ? 0 : Math.min(1, (s.friction * (deep + 2e-5) * 10) / slides);
      x[i]! -= mx * f;
      x[i + 1]! -= my * f;
      x[i + 2]! -= mz * f;
    }
    const floor = s.floor + skin;
    for (let p = 0; p < this.count; p++) {
      const i = 3 * p;
      if (x[i + 1]! >= floor || w[p] === 0) continue;
      x[i + 1] = floor;
      for (const q of [i, i + 2]) x[q]! -= (x[q]! - before[q]!) * Math.min(1, 2 * s.friction);
    }
  }

  // ------------------------------------------------------------ cutting

  /** The most any edge is stretched, as a share of its length. */
  strain(e: number): number {
    return this.apart(this.edges[2 * e]!, this.edges[2 * e + 1]!) / this.length[e]! - 1;
  }
  /**
   * Splits the cloth at a corner: its triangles on one side of the plane through it
   * (given by a direction) keep it, those on the other side get a new one.
   * Returns whether there were any on both sides.
   */
  split(p: number, nx: number, ny: number, nz: number, around: number[]): boolean {
    if (this.count >= this.most) return false;
    const { triangles: t, x } = this;
    const other: number[] = [];
    let here = 0;
    for (const i of around) {
      let s = 0;
      for (let c = 0; c < 3; c++) {
        const q = 3 * t[i + c]!;
        s += (x[q]! - x[3 * p]!) * nx + (x[q + 1]! - x[3 * p + 1]!) * ny + (x[q + 2]! - x[3 * p + 2]!) * nz;
      }
      if (s > 0) other.push(i);
      else here++;
    }
    if (other.length === 0 || here === 0) return false;
    this.copy(p, other);
    this.tears++;
    return true;
  }
  private copy(p: number, triangles: number[]): void {
    const { triangles: t } = this;
    const n = this.count++;
    for (const a of [this.x, this.v, this.before]) a.copyWithin(3 * n, 3 * p, 3 * p + 3);
    this.flat.copyWithin(2 * n, 2 * p, 2 * p + 2);
    this.held[n] = this.held[p]!;
    for (const i of triangles) for (let c = 0; c < 3; c++) if (t[i + c] === p) t[i + c] = n;
  }
  /** For every corner, the triangles round it (by where each begins in the list). */
  fans(): number[][] {
    const f: number[][] = Array.from({ length: this.count }, () => []);
    for (let i = 0; i < this.triangles.length; i += 3) for (let c = 0; c < 3; c++) f[this.triangles[i + c]!]!.push(i);
    return f;
  }
  /** Where two pieces hang together by a single corner only, they are parted: a point holds nothing. */
  free(): void {
    const t = this.triangles;
    this.fans().forEach((fan, p) => {
      if (fan.length < 2 || this.count >= this.most) return;
      const left = new Set(fan);
      const piece = (): number[] => {
        const first = left.values().next().value!;
        left.delete(first);
        const out = [first];
        for (let k = 0; k < out.length; k++) for (const i of [...left]) {
          // Next to each other: they share a second corner.
          let shared = 0;
          for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (t[i + a] === t[out[k]! + b]) shared++;
          if (shared >= 2) {
            left.delete(i);
            out.push(i);
          }
        }
        return out;
      };
      piece();
      while (left.size > 0 && this.count < this.most) this.copy(p, piece());
    });
  }
  /** Tears where an edge is stretched by more than `limit`, the worst places first. Returns how many corners gave way. */
  tear(limit: number, atOnce = 12): number {
    const worst: [number, number][] = [];
    for (let e = 0; e < this.length.length; e++) {
      const s = this.strain(e);
      if (s > limit) worst.push([s, e]);
    }
    if (worst.length === 0) return 0;
    worst.sort((a, b) => b[0] - a[0]);
    const fans = this.fans();
    const done = new Set<number>();
    let n = 0;
    for (const [, e] of worst.slice(0, atOnce)) {
      const [p, q] = [this.edges[2 * e]!, this.edges[2 * e + 1]!];
      if (done.has(p) || done.has(q)) continue;
      const { x } = this;
      const d = [x[3 * q]! - x[3 * p]!, x[3 * q + 1]! - x[3 * p + 1]!, x[3 * q + 2]! - x[3 * p + 2]!] as const;
      // A corner at an edge gives way first: a tear runs on from where it began.
      const order = fans[p]!.length <= fans[q]!.length ? [p, q] : [q, p];
      for (const c of order) {
        if (this.held[c] || !this.split(c, d[0], d[1], d[2], fans[c]!)) continue;
        done.add(p).add(q);
        n++;
        break;
      }
    }
    if (n > 0) {
      this.free();
      this.link();
    }
    return n;
  }
  /**
   * Cuts along the plane triangle eye, from, to: a stroke of the pointer, seen from
   * the eye. The cut follows the mesh's edges, so it is as jagged as they are.
   */
  cut(eye: readonly number[], from: readonly number[], to: readonly number[]): number {
    const a = from.map((v, i) => v - eye[i]!);
    const b = to.map((v, i) => v - eye[i]!);
    const n = [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
    const l = Math.hypot(...n);
    if (l < 1e-9) return 0;
    const m = n.map((v) => v / l);
    // Between the two rays: on the inner side of both planes that hold a ray and the normal.
    const side = (u: number[], w: number[]): number[] => [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
    const [sa, sb] = [side(m, a), side(b, m)];
    const { x, edges } = this;
    const fans = this.fans();
    const done = new Set<number>();
    let cuts = 0;
    for (let e = 0; e < edges.length; e += 2) {
      const [p, q] = [edges[e]!, edges[e + 1]!];
      const h = [p, q].map((c) => (x[3 * c]! - eye[0]!) * m[0]! + (x[3 * c + 1]! - eye[1]!) * m[1]! + (x[3 * c + 2]! - eye[2]!) * m[2]!);
      if (h[0]! > 0 === h[1]! > 0) continue;
      const t = h[0]! / (h[0]! - h[1]!);
      const at = [0, 1, 2].map((c) => x[3 * p + c]! + t * (x[3 * q + c]! - x[3 * p + c]!) - eye[c]!);
      if (at[0]! * sa[0]! + at[1]! * sa[1]! + at[2]! * sa[2]! < 0 || at[0]! * sb[0]! + at[1]! * sb[1]! + at[2]! * sb[2]! < 0) continue;
      const c = Math.abs(h[0]!) < Math.abs(h[1]!) ? p : q;
      if (done.has(c)) continue;
      done.add(c);
      if (this.split(c, m[0]!, m[1]!, m[2]!, fans[c]!)) cuts++;
    }
    if (cuts > 0) {
      this.free();
      this.link();
    }
    return cuts;
  }

  // ------------------------------------------------------------ seeing

  /** Which way the cloth faces at every corner. */
  normals(out: Float32Array): void {
    out.fill(0, 0, 3 * this.count);
    const { triangles: t, x } = this;
    for (let i = 0; i < t.length; i += 3) {
      const [a, b, c] = [3 * t[i]!, 3 * t[i + 1]!, 3 * t[i + 2]!];
      const [ux, uy, uz] = [x[b]! - x[a]!, x[b + 1]! - x[a + 1]!, x[b + 2]! - x[a + 2]!];
      const [vx, vy, vz] = [x[c]! - x[a]!, x[c + 1]! - x[a + 1]!, x[c + 2]! - x[a + 2]!];
      const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      for (const p of [a, b, c]) for (let q = 0; q < 3; q++) out[p + q]! += n[q]!;
    }
    for (let i = 0; i < 3 * this.count; i += 3) {
      const l = Math.sqrt(out[i]! ** 2 + out[i + 1]! ** 2 + out[i + 2]! ** 2) || 1;
      out[i]! /= l;
      out[i + 1]! /= l;
      out[i + 2]! /= l;
    }
  }
  finite(): boolean {
    for (let i = 0; i < 3 * this.count; i++) if (!Number.isFinite(this.x[i]!)) return false;
    return true;
  }
}

/** A rectangle of cloth, `across` by `down` corners, laid into space by `place`. Triangles lean this way and that in turn, so that it folds alike both ways. */
export function sheet(across: number, down: number, wide: number, high: number, place: (u: number, v: number) => [number, number, number], shift = 0): { places: number[]; flat: number[]; triangles: number[] } {
  const places: number[] = [];
  const flat: number[] = [];
  const triangles: number[] = [];
  for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) {
    const [u, v] = [i / (across - 1), j / (down - 1)];
    places.push(...place(u, v));
    flat.push(u * wide + shift, v * high);
  }
  for (let j = 0; j + 1 < down; j++) for (let i = 0; i + 1 < across; i++) {
    const a = j * across + i;
    const [b, c, d] = [a + 1, a + across, a + across + 1];
    if ((i + j) % 2 === 0) triangles.push(a, c, d, a, d, b);
    else triangles.push(a, c, b, b, c, d);
  }
  return { places, flat, triangles };
}
