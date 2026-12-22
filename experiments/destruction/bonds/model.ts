// Stress-based fracture: the panel is a pack of rigid cells joined along
// their shared edges by elastic bonds (Potyondy and Cundall's bonded
// particle model, 2004). Each bond is a short beam glued across the edge: it
// resists being pulled apart, slid, bent and twisted, and the stress in it
// follows from the force and moment it carries,
//
//   σ = F_n / A + |M_t| (T/2) / I_t + |M_z| (b/2) / I_z,
//   τ = |F_s| / A,
//
// with b the edge's length and T the panel's thickness. When σ passes the
// strength the bond is gone, at once and for good, and its load falls on
// its neighbours: that is what makes a crack run. Nothing decides where
// cracks go; the stress wave from the ball does.

import { type Cell, even, voronoi } from "../shared/cells.ts";
import { num, type Params } from "../shared/kit.ts";
import { MIDDLE, setup, type Setup } from "../shared/materials.ts";
import type { Model } from "../shared/model.ts";
import { prism, type Soup, strainColour } from "../shared/paint.ts";
import { Ball, Piece, World } from "../shared/pieces.ts";
import { pull, type Tie, ties } from "../shared/steel.ts";

export interface Bond {
  i: number;
  /** −1 for the frame. */
  j: number;
  k: number;
  back: number;
  ra: [number, number, number];
  rb: [number, number, number];
  /** Rest normal (from i to j) and tangent, in the panel's axes. */
  n: [number, number];
  /** Stiffness: pull, shear, bend about the edge, bend in the plane, twist. */
  kn: number;
  ks: number;
  kt: number;
  kz: number;
  kr: number;
  area: number;
  /** Section moduli: moment over stress. */
  wt: number;
  wz: number;
  strength: number;
  damp: number;
  broken: boolean;
}

export class Bonded implements Model {
  readonly ball: Ball;
  readonly dt: number;
  readonly world: World;
  readonly steel: Tie[];
  readonly cells: Cell[];
  readonly bonds: Bond[] = [];
  readonly open: boolean[][];
  private s: Setup;
  private area = 0;
  private peak = 0;

  constructor(params: Params) {
    this.s = setup(params);
    const m = this.s.material;
    const grain = Math.min(m.grain, 4);
    this.cells = voronoi(even(Math.round(num(params, "pieces", m.cells)), 5, grain), grain);
    this.open = this.cells.map((c) => c.edges.map(() => false));
    this.ball = new Ball(this.s);
    const pieces = this.cells.map((c) => new Piece(c, m.thickness, m.density));
    for (const p of pieces) p.release();
    this.world = new World(pieces, this.ball, m.bounce);
    this.steel = m.bars ? ties(pieces) : [];
    const foot = String(params.held).startsWith("Foot");
    const scale = num(params, "strength", 1);
    const E0 = m.density * m.wave ** 2;
    const T = m.thickness;
    const load = new Float64Array(pieces.length);
    this.cells.forEach((c, i) =>
      c.edges.forEach((e, k) => {
        if ((e.to >= 0 && e.to < i) || e.length < 2e-3) return;
        if (e.to < 0 && foot && e.normal[1] > -0.9) return;
        const other = e.to >= 0 ? this.cells[e.to]!.centre : null;
        const L = other ? Math.hypot(other[0] - c.centre[0], other[1] - c.centre[1]) : 2 * Math.abs((e.mid[0] - c.centre[0]) * e.normal[0] + (e.mid[1] - c.centre[1]) * e.normal[1]);
        // Along the grain or across it: how squarely the edge faces x.
        const along = m.grain > 1 ? e.normal[0] ** 2 : 1;
        const E = E0 * (m.grain > 1 ? 0.2 + 0.8 * along : 1);
        const b = e.length;
        const A = b * T;
        const It = (b * T ** 3) / 12;
        const Iz = (T * b ** 3) / 12;
        const G = 0.4 * E;
        const kn = (E * A) / L;
        const masses = 1 / (1 / pieces[i]!.mass + (e.to >= 0 ? 1 / pieces[e.to]!.mass : 0));
        this.bonds.push({
          i,
          j: e.to,
          k,
          back: e.to >= 0 ? this.cells[e.to]!.edges.findIndex((f) => f.to === i) : -1,
          ra: [e.mid[0] - c.centre[0], e.mid[1] - c.centre[1], 0],
          rb: other ? [e.mid[0] - other[0], e.mid[1] - other[1], 0] : [e.mid[0], e.mid[1] + MIDDLE, 0],
          n: e.normal,
          kn,
          ks: (G * A) / L,
          kt: (E * It) / L,
          kz: (E * Iz) / L,
          kr: (G * (It + Iz)) / L,
          area: A,
          wt: (It * 2) / T,
          wz: (Iz * 2) / b,
          strength: E * (m.across + (m.strain - m.across) * along) * scale,
          // 4% of critical damping for the pair, as a time that multiplies each stiffness.
          damp: 0.08 / Math.sqrt(kn / masses),
          broken: false,
        });
        load[i] = load[i]! + kn / pieces[i]!.mass;
        if (e.to >= 0) load[e.to] = load[e.to]! + kn / pieces[e.to]!.mass;
      }),
    );
    // Joined neighbours do not collide; the bond holds them.
    for (const b of this.bonds) if (b.j >= 0) this.world.joined.add(b.i * pieces.length + b.j);
    // The explicit step must be shorter than 2 / ω of the stiffest cell; a third of that leaves room for bending.
    this.dt = 0.35 / Math.sqrt(Math.max(...load));
  }

  /** The bonds' pushes on their cells for one step; breaks those past their strength. */
  pullBonds(dt: number): void {
    const pieces = this.world.pieces;
    const count = pieces.length;
    for (const p of pieces) p.strain *= 0.97;
    const STILL = { x: [0, 0, 0], R: [1, 0, 0, 0, 1, 0, 0, 0, 1], q: [0, 0, 0, 1], v: [0, 0, 0], w: [0, 0, 0] };
    for (const b of this.bonds) {
      if (b.broken) continue;
      const a = pieces[b.i]!;
      const c = b.j >= 0 ? pieces[b.j]! : STILL;
      const R = a.R;
      const S = c.R;
      // Arms, and the gap between the two sides of the edge.
      const ax = R[0]! * b.ra[0] + R[1]! * b.ra[1];
      const ay = R[3]! * b.ra[0] + R[4]! * b.ra[1];
      const az = R[6]! * b.ra[0] + R[7]! * b.ra[1];
      const cx = S[0]! * b.rb[0] + S[1]! * b.rb[1];
      const cy = S[3]! * b.rb[0] + S[4]! * b.rb[1];
      const cz = S[6]! * b.rb[0] + S[7]! * b.rb[1];
      const t = b.damp;
      // Gap plus damping time × its rate, so one stiffness serves both.
      const gx = c.x[0]! + cx - a.x[0]! - ax + t * (c.v[0]! + c.w[1]! * cz - c.w[2]! * cy - a.v[0]! - a.w[1]! * az + a.w[2]! * ay);
      const gy = c.x[1]! + cy - a.x[1]! - ay + t * (c.v[1]! + c.w[2]! * cx - c.w[0]! * cz - a.v[1]! - a.w[2]! * ax + a.w[0]! * az);
      const gz = c.x[2]! + cz - a.x[2]! - az + t * (c.v[2]! + c.w[0]! * cy - c.w[1]! * cx - a.v[2]! - a.w[0]! * ay + a.w[1]! * ax);
      // The edge's axes, carried round with the first cell: normal, along the edge, through the thickness.
      const [n0, n1] = b.n;
      const nx = R[0]! * n0 + R[1]! * n1;
      const ny = R[3]! * n0 + R[4]! * n1;
      const nz = R[6]! * n0 + R[7]! * n1;
      const zx = R[2]!;
      const zy = R[5]!;
      const zz = R[8]!;
      const tx = ny * zz - nz * zy;
      const ty = nz * zx - nx * zz;
      const tz = nx * zy - ny * zx;
      // The small turn from the first cell to the second (twice the vector part of q_c q_a*).
      const p = a.q;
      const q = c.q;
      const sign = p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]! + p[3]! * q[3]! < 0 ? -2 : 2;
      const wx = sign * (-q[3]! * p[0]! + q[0]! * p[3]! - q[1]! * p[2]! + q[2]! * p[1]!) + t * (c.w[0]! - a.w[0]!);
      const wy = sign * (-q[3]! * p[1]! + q[1]! * p[3]! - q[2]! * p[0]! + q[0]! * p[2]!) + t * (c.w[1]! - a.w[1]!);
      const wz = sign * (-q[3]! * p[2]! + q[2]! * p[3]! - q[0]! * p[1]! + q[1]! * p[0]!) + t * (c.w[2]! - a.w[2]!);
      const gn = gx * nx + gy * ny + gz * nz;
      const fn = b.kn * gn;
      const sx = b.ks * (gx - gn * nx);
      const sy = b.ks * (gy - gn * ny);
      const sz = b.ks * (gz - gn * nz);
      const mt = b.kt * (wx * tx + wy * ty + wz * tz);
      const mz = b.kz * (wx * zx + wy * zy + wz * zz);
      const mn = b.kr * (wx * nx + wy * ny + wz * nz);
      const stress = Math.max(fn / b.area + Math.abs(mt) / b.wt + Math.abs(mz) / b.wz, (0.7 * Math.hypot(sx, sy, sz)) / b.area, -fn / b.area / 8) / b.strength;
      if (stress > a.strain) a.strain = stress;
      if (b.j >= 0 && stress > pieces[b.j]!.strain) pieces[b.j]!.strain = stress;
      if (stress > 1) {
        b.broken = true;
        this.area += b.area;
        this.open[b.i]![b.k] = true;
        if (b.j >= 0) {
          if (b.back >= 0) this.open[b.j]![b.back] = true;
          this.world.joined.delete(b.i * count + b.j);
        }
        continue;
      }
      const fx = (fn * nx + sx) * dt;
      const fy = (fn * ny + sy) * dt;
      const fz = (fn * nz + sz) * dt;
      const Mx = (mt * tx + mz * zx + mn * nx) * dt;
      const My = (mt * ty + mz * zy + mn * ny) * dt;
      const Mz = (mt * tz + mz * zz + mn * nz) * dt;
      kick(a, fx, fy, fz, ay * fz - az * fy + Mx, az * fx - ax * fz + My, ax * fy - ay * fx + Mz, 1);
      if (b.j >= 0) kick(pieces[b.j]!, fx, fy, fz, cy * fz - cz * fy + Mx, cz * fx - cx * fz + My, cx * fy - cy * fx + Mz, -1);
    }
  }

  step(): void {
    const { world, ball, dt } = this;
    this.pullBonds(dt);
    pull(this.steel, dt);
    world.gravity(dt);
    ball.v[1] = ball.v[1]! - 9.81 * dt;
    world.step(dt, 4);
    this.peak = Math.max(this.peak, world.onBall / dt);
  }

  paint(out: Soup, strain: boolean): void {
    const m = this.s.material;
    this.world.pieces.forEach((p, i) => prism(out, p, (k) => this.open[i]![k]! || p.cell.edges[k]!.to < 0, strain ? strainColour(p.strain) : m.colour, strain ? strainColour(p.strain) : m.inside));
  }
  /** Groups of cells still bonded together but not to the frame. */
  loose(): number {
    const n = this.world.pieces.length;
    const parent = Array.from({ length: n + 1 }, (_, i) => i);
    const find = (i: number): number => {
      while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
      return i;
    };
    for (const b of this.bonds) if (!b.broken) parent[find(b.i)] = find(b.j >= 0 ? b.j : n);
    let groups = 0;
    for (let i = 0; i < n; i++) if (find(i) === i && find(n) !== i) groups++;
    return groups;
  }
  cracked(): number {
    return this.area;
  }
  notes(): [string, string][] {
    const broken = this.bonds.reduce((n, b) => n + (b.broken ? 1 : 0), 0);
    return [
      ["bonds broken", `${broken} of ${this.bonds.length}`],
      ["hardest push on the ball", `${Math.round(this.peak / 1000)} kN`],
    ];
  }
}

function kick(p: Piece, fx: number, fy: number, fz: number, tx: number, ty: number, tz: number, sign: number): void {
  const m = p.invMass * sign;
  const { v, w, I } = p;
  v[0] = v[0]! + fx * m;
  v[1] = v[1]! + fy * m;
  v[2] = v[2]! + fz * m;
  w[0] = w[0]! + sign * (I[0]! * tx + I[1]! * ty + I[2]! * tz);
  w[1] = w[1]! + sign * (I[3]! * tx + I[4]! * ty + I[5]! * tz);
  w[2] = w[2]! + sign * (I[6]! * tx + I[7]! * ty + I[8]! * tz);
}
