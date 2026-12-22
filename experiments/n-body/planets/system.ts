// Planets, by the method of Wisdom and Holman (1991).
//
// A planet's way is nearly an ellipse. The others pull it off that way, but a
// thousand times more weakly than the sun holds it. So treat the two apart:
// move everyone along their own ellipse *exactly*, for as long as a step
// lasts, and between two such moves give the small pushes. The step can be a
// large part of a planet's year, where leapfrog would need hundreds.
//
// Places are counted from the sun, speeds from the centre of mass ("democratic
// heliocentric" coordinates: Duncan, Levison and Lee, 1998). Units: the
// distance earth to sun, years, and the sun's mass.

export const GM = 4 * Math.PI * Math.PI;

/** Elements on 1 January 2000 (Standish, JPL): half the long axis, how far from a circle, tilt, and three angles in degrees. */
export const PLANETS: { name: string; mass: number; a: number; e: number; i: number; L: number; near: number; node: number; colour: string; size: number }[] = [
  { name: "Mercury", mass: 1 / 6023600, a: 0.38709927, e: 0.20563593, i: 7.00497902, L: 252.2503235, near: 77.45779628, node: 48.33076593, colour: "#b9b2a6", size: 1.6 },
  { name: "Venus", mass: 1 / 408523.71, a: 0.72333566, e: 0.00677672, i: 3.39467605, L: 181.9790995, near: 131.60246718, node: 76.67984255, colour: "#ecd9a0", size: 2.4 },
  { name: "Earth", mass: 1 / 328900.56, a: 1.00000261, e: 0.01671123, i: -0.00001531, L: 100.46457166, near: 102.93768193, node: 0, colour: "#6ea8ff", size: 2.5 },
  { name: "Mars", mass: 1 / 3098708, a: 1.52371034, e: 0.0933941, i: 1.84969142, L: -4.55343205, near: -23.94362959, node: 49.55953891, colour: "#e8704f", size: 1.9 },
  { name: "Jupiter", mass: 1 / 1047.3486, a: 5.202887, e: 0.04838624, i: 1.30439695, L: 34.39644051, near: 14.72847983, node: 100.47390909, colour: "#e7bd8b", size: 5 },
  { name: "Saturn", mass: 1 / 3497.898, a: 9.53667594, e: 0.05386179, i: 2.48599187, L: 49.95424423, near: 92.59887831, node: 113.66242448, colour: "#ead9a6", size: 4.4 },
  { name: "Uranus", mass: 1 / 22902.98, a: 19.18916464, e: 0.04725744, i: 0.77263783, L: 313.23810451, near: 170.9542763, node: 74.01692503, colour: "#9fe0e6", size: 3.4 },
  { name: "Neptune", mass: 1 / 19412.24, a: 30.06992276, e: 0.00859048, i: 1.77004347, L: -55.12002969, near: 44.96476227, node: 131.78422574, colour: "#6f8dff", size: 3.3 },
];
/** Place and speed on an ellipse, from its elements (angles in radians; M: how far round, by time). */
export function onEllipse(a: number, e: number, i: number, node: number, arg: number, M: number, mu: number, out: Float64Array, v: Float64Array, k: number): void {
  let E = M + e * Math.sin(M);
  for (let q = 0; q < 30; q++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const b = Math.sqrt(1 - e * e);
  const n = Math.sqrt(mu / (a * a * a));
  const r = 1 - e * Math.cos(E);
  const [x, y] = [a * (Math.cos(E) - e), a * b * Math.sin(E)];
  const [vx, vy] = [(-a * n * Math.sin(E)) / r, (a * n * b * Math.cos(E)) / r];
  const [co, so, ci, si, cw, sw] = [Math.cos(node), Math.sin(node), Math.cos(i), Math.sin(i), Math.cos(arg), Math.sin(arg)];
  const p = [co * cw - so * sw * ci, so * cw + co * sw * ci, sw * si];
  const q = [-co * sw - so * cw * ci, -so * sw + co * cw * ci, cw * si];
  for (let c = 0; c < 3; c++) {
    out[k + c] = x * p[c]! + y * q[c]!;
    v[k + c] = vx * p[c]! + vy * q[c]!;
  }
}
export class System {
  /** Those with weight come first. */
  readonly heavy: number;
  count: number;
  readonly mass: Float64Array;
  /** Places, from the sun; speeds, from the centre of mass. */
  readonly x: Float64Array;
  readonly v: Float64Array;
  t = 0;
  /** A star going by: its mass, and where it is at a time. It bends for no one. */
  star: { mass: number; at: (t: number) => [number, number, number] } | null = null;
  private readonly sun = [0, 0, 0];

  constructor(mass: readonly number[], room: number) {
    this.heavy = this.count = mass.length;
    this.mass = Float64Array.from({ length: room }, (_, i) => mass[i] ?? 0);
    this.x = new Float64Array(3 * room);
    this.v = new Float64Array(3 * room);
  }
  /** Turns speeds counted from the sun into speeds counted from the centre of mass. */
  settle(): void {
    let all = 1;
    const s = [0, 0, 0];
    for (let i = 0; i < this.heavy; i++) {
      all += this.mass[i]!;
      for (let c = 0; c < 3; c++) s[c]! += this.mass[i]! * this.v[3 * i + c]!;
    }
    for (let i = 0; i < this.count; i++) for (let c = 0; c < 3; c++) this.v[3 * i + c]! -= s[c]! / all;
  }
  /** Half a step for the sun's own small motion, which moves everyone's place as counted from it. */
  private shift(h: number): void {
    const { x, v, mass } = this;
    const s = this.sun;
    s[0] = s[1] = s[2] = 0;
    for (let i = 0; i < this.heavy; i++) {
      s[0]! += mass[i]! * v[3 * i]!;
      s[1]! += mass[i]! * v[3 * i + 1]!;
      s[2]! += mass[i]! * v[3 * i + 2]!;
    }
    const [a, b, c] = [h * s[0]!, h * s[1]!, h * s[2]!];
    for (let i = 0; i < 3 * this.count; i += 3) {
      x[i]! += a;
      x[i + 1]! += b;
      x[i + 2]! += c;
    }
  }
  /** The pushes the planets give each other, and the light ones. */
  private kick(h: number): void {
    const { x, v, mass, heavy } = this;
    for (let j = 0; j < heavy; j++) {
      const g = GM * mass[j]! * h;
      const xj = x[3 * j]!;
      const yj = x[3 * j + 1]!;
      const zj = x[3 * j + 2]!;
      for (let i = j + 1; i < this.count; i++) {
        const k = 3 * i;
        const dx = x[k]! - xj;
        const dy = x[k + 1]! - yj;
        const dz = x[k + 2]! - zj;
        const d2 = dx * dx + dy * dy + dz * dz + 1e-9;
        const f = 1 / (d2 * Math.sqrt(d2));
        v[k]! -= g * f * dx;
        v[k + 1]! -= g * f * dy;
        v[k + 2]! -= g * f * dz;
        if (i < heavy) {
          const b = GM * mass[i]! * h * f;
          v[3 * j]! += b * dx;
          v[3 * j + 1]! += b * dy;
          v[3 * j + 2]! += b * dz;
        }
      }
    }
    if (this.star) {
      // It pulls on the planet and on the sun; what is felt is the difference.
      const s = this.star.at(this.t);
      const g = GM * this.star.mass * h;
      const r = Math.hypot(...s) ** 3;
      for (let i = 0; i < this.count; i++) {
        const k = 3 * i;
        const d = [s[0] - x[k]!, s[1] - x[k + 1]!, s[2] - x[k + 2]!];
        const f = Math.hypot(...d) ** 3;
        for (let c = 0; c < 3; c++) v[k + c]! += g * (d[c]! / f - s[c]! / r);
      }
    }
  }
  /** Everyone along their own ellipse about the sun, exactly. */
  private glide(h: number): void {
    for (let i = 0; i < this.count; i++) kepler(this.x, this.v, 3 * i, GM, h);
  }
  step(h: number): void {
    this.shift(h / 2);
    this.kick(h / 2);
    this.glide(h);
    this.t += h;
    this.kick(h / 2);
    this.shift(h / 2);
  }
  /** Plain leapfrog in the same coordinates, to compare: the sun's pull is a push like any other. */
  leap(h: number): void {
    this.shift(h / 2);
    this.kick(h / 2);
    const { x, v } = this;
    const drift = (d: number): void => {
      for (let i = 0; i < 3 * this.count; i++) x[i]! += d * v[i]!;
    };
    drift(h / 2);
    for (let k = 0; k < 3 * this.count; k += 3) {
      const r2 = x[k]! ** 2 + x[k + 1]! ** 2 + x[k + 2]! ** 2;
      const f = (GM * h) / (r2 * Math.sqrt(r2));
      v[k]! -= f * x[k]!;
      v[k + 1]! -= f * x[k + 1]!;
      v[k + 2]! -= f * x[k + 2]!;
    }
    drift(h / 2);
    this.t += h;
    this.kick(h / 2);
    this.shift(h / 2);
  }
  energy(): number {
    const { x, v, mass } = this;
    let e = 0;
    const s = [0, 0, 0];
    for (let i = 0; i < this.heavy; i++) {
      const k = 3 * i;
      e += 0.5 * mass[i]! * (v[k]! ** 2 + v[k + 1]! ** 2 + v[k + 2]! ** 2) - (GM * mass[i]!) / Math.hypot(x[k]!, x[k + 1]!, x[k + 2]!);
      for (let c = 0; c < 3; c++) s[c]! += mass[i]! * v[k + c]!;
      for (let j = 0; j < i; j++) e -= (GM * mass[i]! * mass[j]!) / Math.hypot(x[k]! - x[3 * j]!, x[k + 1]! - x[3 * j + 1]!, x[k + 2]! - x[3 * j + 2]!);
    }
    return e + 0.5 * (s[0]! ** 2 + s[1]! ** 2 + s[2]! ** 2);
  }
  /** Half the long axis of someone's present ellipse, and how far it is from a circle. */
  shape(i: number): { a: number; e: number } {
    const { x, v } = this;
    const k = 3 * i;
    // Speeds from the sun: its own is what balances everyone else's.
    const s = [0, 0, 0];
    for (let j = 0; j < this.heavy; j++) for (let c = 0; c < 3; c++) s[c]! += this.mass[j]! * v[3 * j + c]!;
    const [vx, vy, vz] = [v[k]! + s[0]!, v[k + 1]! + s[1]!, v[k + 2]! + s[2]!];
    const r = Math.hypot(x[k]!, x[k + 1]!, x[k + 2]!);
    const mu = GM * (1 + this.mass[i]!);
    const a = 1 / (2 / r - (vx * vx + vy * vy + vz * vz) / mu);
    const [hx, hy, hz] = [x[k + 1]! * vz - x[k + 2]! * vy, x[k + 2]! * vx - x[k]! * vz, x[k]! * vy - x[k + 1]! * vx];
    return { a, e: Math.sqrt(Math.max(0, 1 - (hx * hx + hy * hy + hz * hz) / (mu * a))) };
  }
  /** Takes one of the light ones away. */
  remove(i: number): void {
    const last = --this.count;
    this.x.copyWithin(3 * i, 3 * last, 3 * last + 3);
    this.v.copyWithin(3 * i, 3 * last, 3 * last + 3);
  }
}
/**
 * Moves one body along its conic for a time `h`: an ellipse by the change in
 * its eccentric angle; anything not bound by many short leaps.
 */
export function kepler(x: Float64Array, v: Float64Array, k: number, mu: number, h: number): void {
  const px = x[k]!;
  const py = x[k + 1]!;
  const pz = x[k + 2]!;
  const vx = v[k]!;
  const vy = v[k + 1]!;
  const vz = v[k + 2]!;
  const r = Math.sqrt(px * px + py * py + pz * pz);
  const u = px * vx + py * vy + pz * vz;
  const one = 2 / r - (vx * vx + vy * vy + vz * vz) / mu; // 1 / a
  if (one * r < 1e-3) {
    const n = 64;
    for (let q = 0; q < n; q++) {
      for (let c = k; c < k + 3; c++) x[c]! += ((0.5 * h) / n) * v[c]!;
      const f = (mu * h) / n / Math.hypot(x[k]!, x[k + 1]!, x[k + 2]!) ** 3;
      for (let c = k; c < k + 3; c++) {
        v[c]! -= f * x[c]!;
        x[c]! += ((0.5 * h) / n) * v[c]!;
      }
    }
    return;
  }
  const a = 1 / one;
  const n = Math.sqrt(mu * one * one * one);
  const ec = 1 - r * one; // e cos E at the start
  const es = u / (n * a * a); // e sin E
  let M = n * h;
  M -= 2 * Math.PI * Math.round(M / (2 * Math.PI));
  // How far the angle goes on: Kepler's equation for the difference (Danby).
  let E = M - es + (Math.sin(M - es) * ec + Math.cos(M - es) * es) * 0.85;
  if (Math.abs(E) > 7) E = M;
  let s = 0;
  let c = 1;
  for (let q = 0; q < 12; q++) {
    s = Math.sin(E);
    c = Math.cos(E);
    const f = E - ec * s + es * (1 - c) - M;
    const f1 = 1 - ec * c + es * s;
    const f2 = ec * s + es * c;
    const d = -f / (f1 - (0.5 * f * f2) / f1);
    E += d;
    if (Math.abs(d) < 1e-13) break;
  }
  s = Math.sin(E);
  c = Math.cos(E);
  const to = 1 - ec * c + es * s; // the new distance, in a
  const f = 1 - (a / r) * (1 - c);
  const g = (M - E + s) / n;
  const df = (-n * a * s) / (to * r);
  const dg = 1 - (1 - c) / to;
  x[k] = f * px + g * vx;
  x[k + 1] = f * py + g * vy;
  x[k + 2] = f * pz + g * vz;
  v[k] = df * px + dg * vx;
  v[k + 1] = df * py + dg * vy;
  v[k + 2] = df * pz + dg * vz;
}
const RAD = Math.PI / 180;
/** The sun's planets as they stood on 1 January 2000. `jupiter`: how many times its true mass. `from`: the first planet to include. */
export function solar(room: number, jupiter = 1, from = 0): System {
  const list = PLANETS.slice(from);
  const s = new System(list.map((p) => p.mass * (p.name === "Jupiter" ? jupiter : 1)), list.length + room);
  list.forEach((p, k) => onEllipse(p.a, p.e, p.i * RAD, p.node * RAD, (p.near - p.node) * RAD, (((p.L - p.near) % 360) + 360) % 360 * RAD, GM * (1 + s.mass[k]!), s.x, s.v, 3 * k));
  return s;
}
