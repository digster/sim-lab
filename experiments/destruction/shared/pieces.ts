// Broken pieces as rigid bodies: flat convex prisms (a polygon with the
// panel's thickness) that fall, spin, hit the floor, the ball and each
// other. Contacts are solved by sequential impulses (Catto, 2005): each
// contact in turn gets the push that stops the two bodies approaching, and
// a friction push no larger than μ times it, round after round.
//
// Pieces touch each other through a few small balls set inside each piece's
// corners, tested exactly against the other piece's prism: corners against
// faces, the contacts that matter in a heap, without a full convex solver.

import type { Cell } from "./cells.ts";
import { MIDDLE, type Setup } from "./materials.ts";

export const GRAVITY = 9.81;

export class Body {
  x = [0, 0, 0];
  /** Orientation: a quaternion (x, y, z, w) and the same as a matrix, by rows. */
  q = [0, 0, 0, 1];
  R = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  v = [0, 0, 0];
  w = [0, 0, 0];
  invMass = 0;
  /** Inverse inertia in the body's axes (x y block, then zz), and in the world's. */
  inv = [0, 0, 0, 0];
  I = [0, 0, 0, 0, 0, 0, 0, 0, 0];

  /** Turns the matrices with the quaternion. */
  turn(): void {
    const [x, y, z, w] = this.q as [number, number, number, number];
    const R = this.R;
    R[0] = 1 - 2 * (y * y + z * z);
    R[1] = 2 * (x * y - w * z);
    R[2] = 2 * (x * z + w * y);
    R[3] = 2 * (x * y + w * z);
    R[4] = 1 - 2 * (x * x + z * z);
    R[5] = 2 * (y * z - w * x);
    R[6] = 2 * (x * z - w * y);
    R[7] = 2 * (y * z + w * x);
    R[8] = 1 - 2 * (x * x + y * y);
    const [a, b, d, e] = this.inv as [number, number, number, number];
    for (let r = 0; r < 3; r++) {
      const p = R[r * 3]!;
      const s = R[r * 3 + 1]!;
      const t = R[r * 3 + 2]!;
      for (let c = 0; c < 3; c++) this.I[r * 3 + c] = (p * a + s * b) * R[c * 3]! + (p * b + s * d) * R[c * 3 + 1]! + t * e * R[c * 3 + 2]!;
    }
  }

  /** Moves for `dt` at the present velocities. */
  move(dt: number): void {
    const { x, q, v, w } = this;
    for (let i = 0; i < 3; i++) x[i] = x[i]! + v[i]! * dt;
    const [qx, qy, qz, qw] = q as [number, number, number, number];
    const h = dt / 2;
    const n = [
      qx + h * (w[0]! * qw + w[1]! * qz - w[2]! * qy),
      qy + h * (w[1]! * qw + w[2]! * qx - w[0]! * qz),
      qz + h * (w[2]! * qw + w[0]! * qy - w[1]! * qx),
      qw - h * (w[0]! * qx + w[1]! * qy + w[2]! * qz),
    ];
    const l = Math.hypot(n[0]!, n[1]!, n[2]!, n[3]!);
    for (let i = 0; i < 4; i++) q[i] = n[i]! / l;
    this.turn();
  }

  /** A push j (N s) at an offset r from the centre. */
  push(j: ArrayLike<number>, r: ArrayLike<number>, sign = 1): void {
    const m = this.invMass * sign;
    if (m === 0) return;
    const { v, w, I } = this;
    v[0] = v[0]! + j[0]! * m;
    v[1] = v[1]! + j[1]! * m;
    v[2] = v[2]! + j[2]! * m;
    const tx = (r[1]! * j[2]! - r[2]! * j[1]!) * sign;
    const ty = (r[2]! * j[0]! - r[0]! * j[2]!) * sign;
    const tz = (r[0]! * j[1]! - r[1]! * j[0]!) * sign;
    w[0] = w[0]! + I[0]! * tx + I[1]! * ty + I[2]! * tz;
    w[1] = w[1]! + I[3]! * tx + I[4]! * ty + I[5]! * tz;
    w[2] = w[2]! + I[6]! * tx + I[7]! * ty + I[8]! * tz;
  }
}

export class Piece extends Body {
  readonly cell: Cell;
  /** Corners about the piece's centre, and the small balls inside them (x, y; z is 0). */
  readonly corners: [number, number][];
  readonly feet: [number, number][];
  readonly foot: number;
  readonly half: number;
  readonly mass: number;
  readonly reach: number;
  /** Held in place (still part of the panel). */
  held = true;
  /** For colouring by stress: 0..1. */
  strain = 0;
  private free: [number, number[]];

  constructor(cell: Cell, thickness: number, density: number) {
    super();
    this.cell = cell;
    this.half = thickness / 2;
    const [cx, cy] = cell.centre;
    this.corners = cell.points.map(([x, y]) => [x - cx, y - cy]);
    this.reach = Math.hypot(this.half, Math.max(...this.corners.map(([x, y]) => Math.hypot(x, y))));
    this.x = [cx, cy + MIDDLE, 0];
    this.mass = cell.area * thickness * density;
    // Second moments of the polygon about its centre, then of the prism.
    let xx = 0;
    let yy = 0;
    let xy = 0;
    const n = this.corners.length;
    for (let k = 0; k < n; k++) {
      const a = this.corners[k]!;
      const b = this.corners[(k + 1) % n]!;
      const c = a[0] * b[1] - a[1] * b[0];
      xx += ((a[0] * a[0] + a[0] * b[0] + b[0] * b[0]) * c) / 12;
      yy += ((a[1] * a[1] + a[1] * b[1] + b[1] * b[1]) * c) / 12;
      xy += ((a[0] * b[1] + 2 * a[0] * a[1] + 2 * b[0] * b[1] + b[0] * a[1]) * c) / 24;
    }
    const s = density * thickness;
    const cap = (cell.area * thickness * thickness) / 12;
    const Ixx = s * (yy + cap);
    const Iyy = s * (xx + cap);
    const Ixy = -s * xy;
    const det = Ixx * Iyy - Ixy * Ixy;
    this.free = [1 / this.mass, [Iyy / det, -Ixy / det, Ixx / det, 1 / (s * (xx + yy))]];
    // The balls sit a radius inside the edges, on the line from each corner to the centre.
    this.foot = Math.min(this.half, 0.45 * Math.min(...cell.edges.filter((e) => e.length > 1e-6).map((e) => (e.mid[0] - cx) * e.normal[0] + (e.mid[1] - cy) * e.normal[1])));
    this.feet = this.corners.map(([x, y]) => {
      const l = Math.hypot(x, y) || 1;
      const k = Math.max(0, 1 - (1.4 * this.foot) / l);
      return [x * k, y * k];
    });
    this.turn();
  }

  release(): void {
    this.held = false;
    this.invMass = this.free[0];
    this.inv = this.free[1];
    this.turn();
  }
}

export class Ball extends Body {
  readonly radius: number;
  readonly mass: number;
  constructor(setup: Setup) {
    super();
    this.radius = setup.radius;
    this.mass = setup.mass;
    this.invMass = 1 / setup.mass;
    const i = 1 / (0.4 * setup.mass * setup.radius ** 2);
    this.inv = [i, 0, i, i];
    this.turn();
  }
  energy(): number {
    return 0.5 * this.mass * (this.v[0]! ** 2 + this.v[1]! ** 2 + this.v[2]! ** 2);
  }
}

/** The nearest approach of a ball (centre c, radius r) and a prism: depth (positive when they overlap), and the normal out of the prism, written to `n`. */
export function touch(p: Piece, c: ArrayLike<number>, r: number, n: number[]): number {
  const { R, x, half } = p;
  const dx = c[0]! - x[0]!;
  const dy = c[1]! - x[1]!;
  const dz = c[2]! - x[2]!;
  const lx = R[0]! * dx + R[3]! * dy + R[6]! * dz;
  const ly = R[1]! * dx + R[4]! * dy + R[7]! * dz;
  const lz = R[2]! * dx + R[5]! * dy + R[8]! * dz;
  const flat = Math.abs(lz) - half;
  if (flat > r) return -1;
  const pts = p.corners;
  const edges = p.cell.edges;
  let deep = -Infinity;
  let ex = 0;
  let ey = 0;
  for (let k = 0; k < pts.length; k++) {
    const e = edges[k]!;
    const d = (lx - pts[k]![0]) * e.normal[0] + (ly - pts[k]![1]) * e.normal[1];
    if (d > deep) {
      deep = d;
      ex = e.normal[0];
      ey = e.normal[1];
    }
  }
  if (deep > r) return -1;
  let nx: number;
  let ny: number;
  let nz: number;
  let depth: number;
  if (deep <= 0 && flat <= 0) {
    // The centre is inside: out through the nearest face.
    if (flat > deep) {
      nx = 0;
      ny = 0;
      nz = Math.sign(lz) || 1;
      depth = r - flat;
    } else {
      nx = ex;
      ny = ey;
      nz = 0;
      depth = r - deep;
    }
  } else {
    // Outside: the nearest point of the polygon, then of the thickness.
    let qx = lx;
    let qy = ly;
    if (deep > 0) {
      let near = Infinity;
      for (let k = 0; k < pts.length; k++) {
        const a = pts[k]!;
        const b = pts[(k + 1) % pts.length]!;
        const ux = b[0] - a[0];
        const uy = b[1] - a[1];
        const t = Math.max(0, Math.min(1, ((lx - a[0]) * ux + (ly - a[1]) * uy) / (ux * ux + uy * uy || 1)));
        const px = a[0] + ux * t;
        const py = a[1] + uy * t;
        const d = (lx - px) ** 2 + (ly - py) ** 2;
        if (d < near) {
          near = d;
          qx = px;
          qy = py;
        }
      }
    }
    const qz = Math.max(-half, Math.min(half, lz));
    nx = lx - qx;
    ny = ly - qy;
    nz = lz - qz;
    const d = Math.hypot(nx, ny, nz);
    if (d > r || d < 1e-12) return -1;
    nx /= d;
    ny /= d;
    nz /= d;
    depth = r - d;
  }
  n[0] = R[0]! * nx + R[1]! * ny + R[2]! * nz;
  n[1] = R[3]! * nx + R[4]! * ny + R[5]! * nz;
  n[2] = R[6]! * nx + R[7]! * ny + R[8]! * nz;
  return depth;
}

interface Contact {
  a: Body;
  /** Null for the floor. */
  b: Body | null;
  ra: number[];
  rb: number[];
  n: number[];
  k: number;
  target: number;
  pushed: number;
}

const FRICTION = 0.55;

/** The world of loose pieces and the ball. */
export class World {
  readonly pieces: Piece[];
  readonly ball: Ball;
  readonly bounce: number;
  /** Pairs that are still joined, and so do not collide (index a × count + index b, a < b). */
  joined = new Set<number>();
  /** The push the pieces gave the ball in the last step (N s). */
  onBall = 0;
  private contacts: Contact[] = [];

  constructor(pieces: Piece[], ball: Ball, bounce: number) {
    this.pieces = pieces;
    this.ball = ball;
    this.bounce = bounce;
  }

  private contact(a: Body, b: Body | null, at: number[], n: number[], depth: number, dt: number, bounce: number): void {
    const ra = [at[0]! - a.x[0]!, at[1]! - a.x[1]!, at[2]! - a.x[2]!];
    const rb = b ? [at[0]! - b.x[0]!, at[1]! - b.x[1]!, at[2]! - b.x[2]!] : ra;
    const k = inverse(a, ra, n) + (b ? inverse(b, rb, n) : 0);
    if (k <= 0) return;
    const approach = relative(a, b, ra, rb, n);
    // Bounce back from a real impact; otherwise ease overlaps apart.
    const target = approach < -0.6 ? -bounce * approach : Math.min(1.5, (0.2 * Math.max(0, depth - 0.002)) / dt);
    this.contacts.push({ a, b, ra, rb, n: [n[0]!, n[1]!, n[2]!], k: 1 / k, target, pushed: 0 });
  }

  /** One step: contacts found, velocities made to agree with them, then everything moved. Outside forces are already in the velocities. */
  step(dt: number, rounds = 8): void {
    const { pieces, ball } = this;
    const contacts = this.contacts;
    contacts.length = 0;
    const n = [0, 0, 0];
    const at = [0, 0, 0];
    // Pieces and the floor: the prism's corners.
    for (const p of pieces) {
      if (p.held || p.x[1]! > p.reach) continue;
      for (const [cx, cy] of p.corners) {
        for (const cz of [-p.half, p.half]) {
          const y = p.x[1]! + p.R[3]! * cx + p.R[4]! * cy + p.R[5]! * cz;
          if (y > 0) continue;
          at[0] = p.x[0]! + p.R[0]! * cx + p.R[1]! * cy + p.R[2]! * cz;
          at[1] = y;
          at[2] = p.x[2]! + p.R[6]! * cx + p.R[7]! * cy + p.R[8]! * cz;
          this.contact(p, null, at, [0, 1, 0], -y, dt, this.bounce);
        }
      }
    }
    // The ball: the floor, then every piece.
    if (ball.x[1]! < ball.radius) this.contact(ball, null, [ball.x[0]!, 0, ball.x[2]!], [0, 1, 0], ball.radius - ball.x[1]!, dt, 0.3);
    const first = contacts.length;
    for (const p of pieces) {
      const r = p.reach + ball.radius;
      if ((p.x[0]! - ball.x[0]!) ** 2 + (p.x[1]! - ball.x[1]!) ** 2 + (p.x[2]! - ball.x[2]!) ** 2 > r * r) continue;
      const depth = touch(p, ball.x, ball.radius, n);
      if (depth <= 0) continue;
      for (let i = 0; i < 3; i++) at[i] = ball.x[i]! - n[i]! * ball.radius;
      this.contact(ball, p, at, n, depth, dt, this.bounce);
    }
    const last = contacts.length;
    // Pieces and each other: the balls in one's corners against the other's prism.
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i]!;
      for (let j = i + 1; j < pieces.length; j++) {
        const q = pieces[j]!;
        if (p.held && q.held) continue;
        const r = p.reach + q.reach;
        const dx = p.x[0]! - q.x[0]!;
        const dy = p.x[1]! - q.x[1]!;
        const dz = p.x[2]! - q.x[2]!;
        if (dx * dx + dy * dy + dz * dz > r * r || this.joined.has(i * pieces.length + j)) continue;
        for (const [a, b] of [[p, q], [q, p]] as const) {
          for (const [fx, fy] of a.feet) {
            const c = [a.x[0]! + a.R[0]! * fx + a.R[1]! * fy, a.x[1]! + a.R[3]! * fx + a.R[4]! * fy, a.x[2]! + a.R[6]! * fx + a.R[7]! * fy];
            const depth = touch(b, c, a.foot, n);
            if (depth <= 0.001) continue;
            for (let m = 0; m < 3; m++) at[m] = c[m]! - n[m]! * a.foot;
            this.contact(a, b, at, n, depth, dt, 0);
          }
        }
      }
    }
    for (let round = 0; round < rounds; round++) {
      for (const c of contacts) {
        const { a, b, ra, rb } = c;
        const vn = relative(a, b, ra, rb, c.n);
        const old = c.pushed;
        c.pushed = Math.max(0, old + (c.target - vn) * c.k);
        const j = c.pushed - old;
        const push = [c.n[0]! * j, c.n[1]! * j, c.n[2]! * j];
        a.push(push, ra);
        b?.push(push, rb, -1);
        // Friction: against the sliding left, at most μ times the push.
        const s = [0, 0, 0];
        slide(a, b, ra, rb, c.n, s);
        const speed = Math.hypot(s[0]!, s[1]!, s[2]!);
        if (speed < 1e-6) continue;
        const f = Math.min(speed * c.k * 0.6, FRICTION * Math.max(0, c.pushed) * 0.5) / speed;
        const drag = [-s[0]! * f, -s[1]! * f, -s[2]! * f];
        a.push(drag, ra);
        b?.push(drag, rb, -1);
      }
    }
    this.onBall = 0;
    for (let i = first; i < last; i++) this.onBall += contacts[i]!.pushed;
    for (const p of pieces) if (!p.held) p.move(dt);
    ball.move(dt);
  }

  gravity(dt: number): void {
    for (const p of this.pieces) if (!p.held) p.v[1] = p.v[1]! - GRAVITY * dt;
  }

  /** Total momentum of the loose pieces and the ball. */
  momentum(): [number, number, number] {
    const out: [number, number, number] = [0, 0, 0];
    for (const b of [this.ball, ...this.pieces.filter((p) => !p.held)]) for (let i = 0; i < 3; i++) out[i] = out[i]! + b.v[i]! / b.invMass;
    return out;
  }
}

/** How much a unit push along n at r speeds that point up along n. */
function inverse(b: Body, r: number[], n: number[]): number {
  const tx = r[1]! * n[2]! - r[2]! * n[1]!;
  const ty = r[2]! * n[0]! - r[0]! * n[2]!;
  const tz = r[0]! * n[1]! - r[1]! * n[0]!;
  const I = b.I;
  return b.invMass + tx * (I[0]! * tx + I[1]! * ty + I[2]! * tz) + ty * (I[3]! * tx + I[4]! * ty + I[5]! * tz) + tz * (I[6]! * tx + I[7]! * ty + I[8]! * tz);
}

function slide(a: Body, b: Body | null, ra: number[], rb: number[], n: number[], out: number[]): void {
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3;
    const k = (i + 2) % 3;
    out[i] = a.v[i]! + a.w[j]! * ra[k]! - a.w[k]! * ra[j]! - (b ? b.v[i]! + b.w[j]! * rb[k]! - b.w[k]! * rb[j]! : 0);
  }
  const d = out[0]! * n[0]! + out[1]! * n[1]! + out[2]! * n[2]!;
  for (let i = 0; i < 3; i++) out[i] = out[i]! - d * n[i]!;
}

function relative(a: Body, b: Body | null, ra: number[], rb: number[], n: number[]): number {
  let s = 0;
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3;
    const k = (i + 2) % 3;
    s += n[i]! * (a.v[i]! + a.w[j]! * ra[k]! - a.w[k]! * ra[j]! - (b ? b.v[i]! + b.w[j]! * rb[k]! - b.w[k]! * rb[j]! : 0));
  }
  return s;
}
