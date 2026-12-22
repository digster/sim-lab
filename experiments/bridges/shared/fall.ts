// The bridge in motion: joints as masses, members as springs that break,
// vehicles as bodies on sprung wheels, stepped many thousand times a second.

import { BAY, type Bridge, E, length, SPAN, strength, weight } from "./bridge.ts";
import { GRAVITY, reach, tonnes, type Vehicle } from "./traffic.ts";

/** The physics step (s): a fifth of the time sound takes along the shortest member. */
export const STEP = 1.25e-4;
export const WATER = -7;

export interface Bar {
  a: number;
  b: number;
  L: number;
  k: number;
  damp: number;
  pull: number;
  push: number;
  kind: "steel" | "deck" | "cable";
  area: number;
  /** Which member of the bridge it was, and whether it has come apart from the rest. */
  member: number;
  loose: boolean;
  force: number;
}

export class Truck {
  readonly v: Vehicle;
  /** The body: place of its middle, height, tilt, and their rates. */
  x: number;
  y: number;
  t = 0;
  vx: number;
  vy = 0;
  vt = 0;
  readonly mass: number;
  readonly middle: number;
  private inertia: number;
  /** Each wheel's push on the road last step (kN). */
  readonly press: number[];

  constructor(v: Vehicle, front: number, speed: number) {
    this.v = v;
    this.mass = tonnes(v);
    // Its weight's middle, behind the front axle.
    this.middle = v.axles.reduce((a, [d, w]) => a + d * w, 0) / this.mass;
    this.x = front - this.middle;
    this.y = REST;
    this.vx = speed;
    const L = reach(v) + v.nose + v.tail;
    this.inertia = (this.mass * (L * L + v.tall ** 2)) / 12;
    this.press = v.axles.map(() => 0);
  }
  /** A wheel's hub. */
  wheel(i: number): [number, number] {
    const d = this.middle - this.v.axles[i]![0];
    return [this.x + d * Math.cos(this.t), this.y + d * Math.sin(this.t)];
  }
  step(w: World, speed: number, dt: number): void {
    let fx = 0;
    let fy = -this.mass * GRAVITY;
    let m = 0;
    this.v.axles.forEach(([, load], i) => {
      const [x, y] = this.wheel(i);
      const rx = x - this.x;
      const ry = y - this.y;
      const ux = this.vx - this.vt * ry;
      const uy = this.vy + this.vt * rx;
      const road = w.road(x);
      this.press[i] = 0;
      if (!road || y - road.y > REST || y - road.y < -1.2) return;
      // A spring that sags 8 cm under the axle's own load, with a damper; and drive or brakes towards the wanted speed.
      const k = (load * GRAVITY) / 0.08;
      // The road's own unevenness: a dip at every joint of the deck, which a moving wheel takes as a knock.
      const phase = (2 * Math.PI * x) / BAY;
      const over = x > 0 && x < SPAN ? w.bumps : 0;
      const squeeze = REST - (y - road.y) - over * (0.5 + 0.5 * Math.cos(phase));
      const rise = over * 0.5 * Math.sin(phase) * ((2 * Math.PI) / BAY) * ux;
      const push = Math.max(0, k * squeeze - 0.3 * Math.sqrt(k * load) * 2 * (uy - road.vy - rise));
      const pull = Math.max(-0.6 * push, Math.min(0.6 * push, load * 6 * (speed - ux)));
      const nx = -Math.sin(road.slope);
      const ny = Math.cos(road.slope);
      const gx = push * nx + pull * ny;
      const gy = push * ny - pull * nx;
      this.press[i] = push;
      fx += gx;
      fy += gy;
      m += rx * gy - ry * gx;
      road.push(-gx, -gy);
    });
    // In the river it wallows to a stop.
    if (this.y < WATER + 1.2) {
      fy += this.mass * GRAVITY * 0.9 - this.vy * this.mass * 3;
      fx -= this.vx * this.mass * 3;
      m -= this.vt * this.inertia * 3;
    }
    this.vx += (fx / this.mass) * dt;
    this.vy += (fy / this.mass) * dt;
    this.vt += (m / this.inertia) * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.t += this.vt * dt;
  }
}
/** A wheel hub's height over the road with its spring at full length. */
export const REST = 0.62;

export class World {
  readonly n: () => number;
  /** Joints: place, speed (x y), and mass (tonnes; 0 for held ones, by direction). */
  x: number[] = [];
  v: number[] = [];
  mass: number[] = [];
  hold: boolean[] = [];
  bars: Bar[] = [];
  trucks: Truck[] = [];
  /** How deep the road dips at each of its joints (m). */
  bumps = 0;
  time = 0;
  /** Members broken, in order, and when. */
  broken: { member: number; time: number }[] = [];
  private f: Float64Array = new Float64Array(0);

  constructor(b: Bridge, moved?: Float64Array) {
    this.n = () => this.mass.length;
    b.joints.forEach((j, i) => {
      this.x.push(j.x + (moved?.[i * 2] ?? 0), j.y + (moved?.[i * 2 + 1] ?? 0));
      this.v.push(0, 0);
      this.mass.push(0);
      this.hold.push(!!j.fx, !!j.fy);
    });
    b.members.forEach((m, i) => {
      const L = length(b, m);
      const w = weight(m, L) / GRAVITY;
      this.mass[m.a] = this.mass[m.a]! + w / 2;
      this.mass[m.b] = this.mass[m.b]! + w / 2;
      const s = strength(m, L);
      const k = (E * m.area) / L;
      this.bars.push({ a: m.a, b: m.b, L, k, damp: 0, pull: s.pull, push: s.push, kind: m.kind, area: m.area, member: i, loose: false, force: 0 });
    });
    for (const q of this.bars) {
      // Joints lighter than this would ring too fast to follow: gussets and bolts make up the difference.
      for (const j of [q.a, q.b]) this.mass[j] = Math.max(this.mass[j]!, 0.12);
      q.damp = 0.06 * Math.sqrt(q.k * Math.min(this.mass[q.a]!, this.mass[q.b]!));
    }
  }

  /** The road under a point: its height, slope and speed there, and a way to push on it. */
  road(x: number): { y: number; vy: number; slope: number; push: (fx: number, fy: number) => void } | null {
    if (x < this.x[this.first]! || x > this.x[this.last]!) return { y: 0, vy: 0, slope: 0, push: () => {} };
    let best: Bar | null = null;
    let high = -Infinity;
    for (const b of this.bars) {
      if (b.kind !== "deck") continue;
      const xa = this.x[b.a * 2]!;
      const xb = this.x[b.b * 2]!;
      if (x < Math.min(xa, xb) || x > Math.max(xa, xb) || Math.abs(xa - xb) < 0.2) continue;
      const y = this.x[b.a * 2 + 1]! + ((x - xa) / (xb - xa)) * (this.x[b.b * 2 + 1]! - this.x[b.a * 2 + 1]!);
      if (y > high) {
        high = y;
        best = b;
      }
    }
    if (!best) return null;
    const { a, b } = best;
    const t = (x - this.x[a * 2]!) / (this.x[b * 2]! - this.x[a * 2]!);
    return {
      y: high,
      vy: this.v[a * 2 + 1]! * (1 - t) + this.v[b * 2 + 1]! * t,
      slope: Math.atan((this.x[b * 2 + 1]! - this.x[a * 2 + 1]!) / (this.x[b * 2]! - this.x[a * 2]!)),
      push: (fx, fy) => {
        this.f[a * 2] = this.f[a * 2]! + fx * (1 - t);
        this.f[a * 2 + 1] = this.f[a * 2 + 1]! + fy * (1 - t);
        this.f[b * 2] = this.f[b * 2]! + fx * t;
        this.f[b * 2 + 1] = this.f[b * 2 + 1]! + fy * t;
      },
    };
  }
  /** The joints at the two ends of the road. */
  first = 0;
  last = 1;

  step(speed: number, dt = STEP): void {
    const { x, v, mass, hold } = this;
    if (this.f.length !== x.length) this.f = new Float64Array(x.length);
    const f = this.f;
    f.fill(0);
    for (const t of this.trucks) t.step(this, speed, dt);
    for (const b of this.bars) {
      const a2 = b.a * 2;
      const b2 = b.b * 2;
      const dx = x[b2]! - x[a2]!;
      const dy = x[b2 + 1]! - x[a2 + 1]!;
      const l = Math.sqrt(dx * dx + dy * dy) || 1e-9;
      const c = dx / l;
      const s = dy / l;
      let g = b.k * (l - b.L) + b.damp * ((v[b2]! - v[a2]!) * c + (v[b2 + 1]! - v[a2 + 1]!) * s);
      if (b.kind === "cable" && l < b.L) g = 0;
      b.force = b.k * (l - b.L);
      if (b.kind === "cable" && b.force < 0) b.force = 0;
      f[a2] = f[a2]! + g * c;
      f[a2 + 1] = f[a2 + 1]! + g * s;
      f[b2] = f[b2]! - g * c;
      f[b2 + 1] = f[b2 + 1]! - g * s;
    }
    for (let i = 0; i < mass.length; i++) {
      const m = mass[i]!;
      const deep = x[i * 2 + 1]! < WATER;
      for (const d of [0, 1]) {
        const k = i * 2 + d;
        if (hold[k]) continue;
        let a = f[k]! / m - (d ? GRAVITY : 0);
        if (deep) a += -4 * v[k]! + (d ? GRAVITY * 0.7 : 0);
        v[k] = v[k]! + a * dt;
        x[k] = x[k]! + v[k]! * dt;
      }
      if (x[i * 2 + 1]! < WATER - 1.5) {
        x[i * 2 + 1] = WATER - 1.5;
        v[i * 2] = v[i * 2 + 1] = 0;
      }
    }
    this.time += dt;
    // What is past its strength goes: it comes off its joints and falls as a bar of its own.
    for (const b of this.bars) if (!b.loose && (b.force > b.pull || (b.kind !== "cable" && -b.force > b.push))) this.snap(b);
  }

  private snap(b: Bar): void {
    this.broken.push({ member: b.member, time: this.time });
    b.loose = true;
    const w = Math.max(0.06, (b.L * b.area * 0.0077) / GRAVITY / 2);
    for (const end of ["a", "b"] as const) {
      const j = b[end];
      this.x.push(this.x[j * 2]!, this.x[j * 2 + 1]!);
      this.v.push(this.v[j * 2]!, this.v[j * 2 + 1]!);
      this.mass.push(w);
      this.hold.push(false, false);
      this.mass[j] = Math.max(0.12, this.mass[j]! - w);
      b[end] = this.mass.length - 1;
    }
    // A buckled strut or a snapped tie no longer holds its shape stiffly.
    b.k = Math.min(b.k, 400);
    b.L *= b.force < 0 ? 0.82 : 1;
    b.damp = 0.3 * Math.sqrt(b.k * w);
    b.pull = b.push = Infinity;
    if (b.kind === "deck") b.kind = "steel";
    this.f = new Float64Array(this.x.length);
  }

  /** Settles under its own weight, with its springs damped hard, so the show starts at rest. */
  settle(seconds: number): void {
    const damp = this.bars.map((b) => b.damp);
    const [pull, push] = [this.bars.map((b) => b.pull), this.bars.map((b) => b.push)];
    for (const b of this.bars) {
      b.damp *= 6;
      b.pull = b.push = Infinity;
    }
    for (let t = 0; t < seconds; t += STEP) {
      this.step(0);
      for (let i = 0; i < this.v.length; i++) this.v[i] = this.v[i]! * 0.9995;
    }
    this.bars.forEach((b, i) => {
      b.damp = damp[i]!;
      b.pull = pull[i]!;
      b.push = push[i]!;
    });
    this.time = 0;
  }
}
