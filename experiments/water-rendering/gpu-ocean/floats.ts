// Things that float. Each is a rigid box, for the water's purposes, divided
// into small lumps. A lump under the surface is pushed up by the weight of
// the water it displaces (Archimedes), and dragged along by the water's own
// motion; the sum of those pushes, at the places they act, moves and turns
// the box. Nothing tells a boat to pitch over a wave.

export interface Water {
  height(x: number, z: number): number;
  velocity(x: number, z: number): [number, number, number];
}
export type Kind = "crate" | "buoy" | "boat";
export interface Shape {
  /** Full size (m), mass (kg), and how far below the middle its weight sits (m). */
  size: [number, number, number];
  mass: number;
  keel: number;
}
export const SHAPES: Record<Kind, Shape> = {
  crate: { size: [1.7, 1.7, 1.7], mass: 1900, keel: 0 },
  buoy: { size: [1.5, 1.3, 1.5], mass: 900, keel: 0.7 },
  boat: { size: [2.6, 1.5, 7.6], mass: 7600, keel: 0.75 },
};
const RHO = 1025;
const G = 9.81;

type V3 = [number, number, number];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export class Float {
  readonly kind: Kind;
  readonly shape: Shape;
  x: V3;
  v: V3 = [0, 0, 0];
  /** Orientation (x, y, z, w) and turning rate, in the world. */
  q: [number, number, number, number];
  w: V3 = [0, 0, 0];
  /** A point it is being pulled towards, or null. */
  hold: V3 | null = null;
  /** The share of it under water. */
  under = 0;
  private lumps: V3[] = [];
  private volume: number;
  private inertia: V3;

  constructor(kind: Kind, at: V3, heading = 0) {
    this.kind = kind;
    this.shape = SHAPES[kind];
    this.x = [...at];
    this.q = [0, Math.sin(heading / 2), 0, Math.cos(heading / 2)];
    const [a, b, c] = this.shape.size;
    const [i, j, k] = kind === "boat" ? [3, 3, 7] : [3, 3, 3];
    for (let u = 0; u < i; u++) {
      for (let v = 0; v < j; v++) {
        for (let w = 0; w < k; w++) {
          const p: V3 = [((u + 0.5) / i - 0.5) * a, ((v + 0.5) / j - 0.5) * b, ((w + 0.5) / k - 0.5) * c];
          // A hull narrows towards the bow and the keel.
          if (kind === "boat" && Math.abs(p[0]) > (a / 2) * (0.35 + 0.65 * ((v + 0.5) / j)) * (1 - 0.75 * Math.max(0, (2 * p[2]) / c) ** 2)) continue;
          this.lumps.push([p[0], p[1] + this.shape.keel, p[2]]);
        }
      }
    }
    this.volume = (a * b * c) / (i * j * k);
    const m = this.shape.mass;
    this.inertia = [(m * (b * b + c * c)) / 12, (m * (a * a + c * c)) / 12, (m * (a * a + b * b)) / 12];
  }

  /** The orientation as three columns. */
  axes(): [V3, V3, V3] {
    const [x, y, z, w] = this.q;
    return [
      [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)],
      [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)],
      [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)],
    ];
  }

  step(dt: number, water: Water): void {
    const [X, Y, Z] = this.axes();
    const m = this.shape.mass;
    const f: V3 = [0, -m * G, 0];
    const t: V3 = [0, 0, 0];
    let wet = 0;
    for (const l of this.lumps) {
      const r: V3 = [X[0] * l[0] + Y[0] * l[1] + Z[0] * l[2], X[1] * l[0] + Y[1] * l[1] + Z[1] * l[2], X[2] * l[0] + Y[2] * l[1] + Z[2] * l[2]];
      const px = this.x[0] + r[0];
      const py = this.x[1] + r[1];
      const pz = this.x[2] + r[2];
      const half = this.shape.size[1] / 6;
      // How much of the lump is under: it slips in over its own height, not all at once.
      const deep = Math.max(0, Math.min(1, 0.5 + (water.height(px, pz) - py) / (2 * half)));
      if (deep === 0) continue;
      wet += deep;
      const s = cross(this.w, r);
      const u = water.velocity(px, pz);
      const rel: V3 = [u[0] - this.v[0] - s[0], u[1] - this.v[1] - s[1], u[2] - this.v[2] - s[2]];
      const push = RHO * this.volume * deep;
      const speed = Math.hypot(...rel);
      const drag = push * (0.9 + 0.7 * speed);
      const g: V3 = [rel[0] * drag, rel[1] * drag * 1.6, rel[2] * drag];
      if (this.kind === "boat") {
        // A hull slides along far more easily than sideways.
        const along = g[0] * Z[0] + g[1] * Z[1] + g[2] * Z[2];
        for (let i = 0; i < 3; i++) g[i] = g[i]! - 0.75 * along * Z[i]!;
      }
      g[1] += push * G;
      const q = cross(r, g);
      for (let i = 0; i < 3; i++) {
        f[i] = f[i]! + g[i]!;
        t[i] = t[i]! + q[i]!;
      }
    }
    this.under = wet / this.lumps.length;
    if (this.hold) for (let i = 0; i < 3; i++) f[i] = f[i]! + m * (14 * (this.hold[i]! - this.x[i]!) - 6 * this.v[i]!) * (i === 1 ? 0.5 : 1);
    for (let i = 0; i < 3; i++) this.v[i] = this.v[i]! + (f[i]! / m) * dt;
    // The torque in the body's axes, over its inertia, back into the world's.
    const axes = [X, Y, Z];
    for (let a = 0; a < 3; a++) {
      const A = axes[a]!;
      const turn = ((t[0] * A[0] + t[1] * A[1] + t[2] * A[2]) / this.inertia[a]!) * dt;
      for (let i = 0; i < 3; i++) this.w[i] = this.w[i]! + turn * A[i]!;
    }
    const slow = Math.exp(-0.35 * dt);
    for (let i = 0; i < 3; i++) {
      this.w[i] = this.w[i]! * slow;
      this.x[i] = this.x[i]! + this.v[i]! * dt;
    }
    const [x, y, z, w] = this.q;
    const [a, b, c] = this.w.map((v) => v * dt * 0.5) as V3;
    const n: [number, number, number, number] = [x + a * w + b * z - c * y, y + b * w + c * x - a * z, z + c * w + a * y - b * x, w - a * x - b * y - c * z];
    const l = Math.hypot(...n);
    this.q = n.map((v) => v / l) as [number, number, number, number];
  }
}

/** Keeps floating things out of each other: a springy push between them, as if each were a ball (three in a row for the boat). */
export function jostle(all: Float[], dt: number): void {
  const balls = all.map((f) => {
    const r = Math.min(f.shape.size[0], f.shape.size[2]) * 0.56;
    const Z = f.axes()[2];
    const along = f.kind === "boat" ? [-2.4, 0, 2.4] : [0];
    return along.map((s) => ({ p: f.x.map((v, i) => v + Z[i]! * s) as V3, r }));
  });
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      for (const a of balls[i]!) {
        for (const b of balls[j]!) {
          const d: V3 = [b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]];
          const l = Math.hypot(...d) || 1e-6;
          const deep = a.r + b.r - l;
          if (deep <= 0) continue;
          const f = all[i]!;
          const g = all[j]!;
          const m = 1 / (1 / f.shape.mass + 1 / g.shape.mass);
          const push = m * 60 * deep * dt;
          for (let k = 0; k < 3; k++) {
            f.v[k] = f.v[k]! - ((d[k]! / l) * push) / f.shape.mass;
            g.v[k] = g.v[k]! + ((d[k]! / l) * push) / g.shape.mass;
          }
        }
      }
    }
  }
}
