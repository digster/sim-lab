// A flock of birds in three dimensions, by Reynolds' three rules (1987): keep
// a little apart from those beside you, fly the way they fly, and stay with
// them. What a bird goes by is either everyone within so many metres, as
// Reynolds had it, or its nearest six or seven however far they are, as
// starlings over Rome were found to do (Ballerini and others, 2008).

import { gaussian, random } from "../shared/kit.ts";

export interface Rules {
  apart: number;
  along: number;
  together: number;
  /** Nearest so many, or everyone within `sight` metres if 0. */
  heeds: number;
  sight: number;
  /** Speed they like (m/s), and how hard they can turn (m/s²). */
  speed: number;
  turn: number;
  /** How far from the middle of things they will go (m). */
  range: number;
}
const CELL = 5;
const G = 26;
export class Flock {
  readonly n: number;
  x: Float32Array;
  v: Float32Array;
  a: Float32Array;
  /** How crowded each bird is, for its colour. */
  close: Float32Array;
  falcon: { x: [number, number, number]; v: [number, number, number]; rest: number; dive: number } | null = null;
  time = 0;
  scattered = 0;
  private head = new Int32Array(G * G * G);
  private next: Int32Array;
  private rand: () => number;
  private turnOf = 0;
  constructor(n: number, seed = 1) {
    this.n = n;
    this.rand = random(seed);
    this.x = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.a = new Float32Array(n * 3);
    this.close = new Float32Array(n);
    this.next = new Int32Array(n);
    const r = 1.6 * Math.cbrt(n);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        this.x[i * 3 + k] = r * 0.7 * gaussian(this.rand) + (k === 1 ? 32 : 0);
        this.v[i * 3 + k] = (k === 0 ? 9 : 0) + 3 * gaussian(this.rand);
      }
    }
  }
  private cell(i: number): number {
    const q = (k: number, mid: number): number => Math.min(G - 1, Math.max(0, Math.floor((this.x[i * 3 + k]! - mid) / CELL + G / 2)));
    return (q(2, 0) * G + q(1, 32)) * G + q(0, 0);
  }
  private index(): void {
    this.head.fill(-1);
    for (let i = 0; i < this.n; i++) {
      const c = this.cell(i);
      this.next[i] = this.head[c]!;
      this.head[c] = i;
    }
  }
  /** Those a bird goes by: their numbers and squared distances, nearest first if it counts them. */
  neighbours(i: number, heeds: number, sight: number, who: Int32Array, how: Float32Array): number {
    const { x } = this;
    const [px, py, pz] = [x[i * 3]!, x[i * 3 + 1]!, x[i * 3 + 2]!];
    const at = (v: number, mid: number): number => Math.min(G - 1, Math.max(0, Math.floor((v - mid) / CELL + G / 2)));
    const [cx, cy, cz] = [at(px, 0), at(py, 32), at(pz, 0)];
    const most = heeds > 0 ? heeds : who.length;
    let n = 0;
    const far = heeds > 0 ? Infinity : sight * sight;
    // Rings of cells outwards, until those not yet looked in are further than the worst kept.
    const rings = heeds > 0 ? 4 : Math.ceil(sight / CELL);
    for (let ring = 0; ring <= rings; ring++) {
      if (heeds > 0 && n === most && how[n - 1]! < ((ring - 1) * CELL) ** 2) break;
      for (let c = Math.max(0, cz - ring); c <= Math.min(G - 1, cz + ring); c++) {
        for (let b = Math.max(0, cy - ring); b <= Math.min(G - 1, cy + ring); b++) {
          for (let a = Math.max(0, cx - ring); a <= Math.min(G - 1, cx + ring); a++) {
            if (Math.max(Math.abs(a - cx), Math.abs(b - cy), Math.abs(c - cz)) !== ring) continue;
            for (let j = this.head[(c * G + b) * G + a]!; j >= 0; j = this.next[j]!) {
              if (j === i) continue;
              const d = (x[j * 3]! - px) ** 2 + (x[j * 3 + 1]! - py) ** 2 + (x[j * 3 + 2]! - pz) ** 2;
              if (d > far || (n === most && d >= how[n - 1]!)) continue;
              // Put in its place, nearest first.
              let k = n < most ? n++ : n - 1;
              while (k > 0 && how[k - 1]! > d) {
                how[k] = how[k - 1]!;
                who[k] = who[k - 1]!;
                k--;
              }
              how[k] = d;
              who[k] = j;
            }
          }
        }
      }
    }
    return n;
  }
  step(dt: number, r: Rules): void {
    this.time += dt;
    this.index();
    const { x, v, a, n } = this;
    const who = new Int32Array(r.heeds > 0 ? r.heeds : 60);
    const how = new Float32Array(who.length);
    const f = this.falcon;
    // Half of them make up their minds each step, the other half next time.
    this.turnOf ^= 1;
    let scattered = 0;
    for (let i = this.turnOf; i < n; i += 2) {
      const k = i * 3;
      const m = this.neighbours(i, r.heeds, r.sight, who, how);
      let [sx, sy, sz, ax, ay, az, cx, cy, cz] = [0, 0, 0, 0, 0, 0, 0, 0, 0];
      for (let q = 0; q < m; q++) {
        const j = who[q]! * 3;
        const d = Math.sqrt(how[q]!) || 1e-3;
        const [dx, dy, dz] = [x[j]! - x[k]!, x[j + 1]! - x[k + 1]!, x[j + 2]! - x[k + 2]!];
        if (d < 1.7) {
          const w = (1.7 - d) / d;
          sx -= dx * w;
          sy -= dy * w;
          sz -= dz * w;
        }
        ax += v[j]! - v[k]!;
        ay += v[j + 1]! - v[k + 1]!;
        az += v[j + 2]! - v[k + 2]!;
        cx += dx;
        cy += dy;
        cz += dz;
      }
      this.close[i] = m ? Math.sqrt(how[Math.min(m, 6) - 1]!) : 9;
      const by = 1 / Math.max(m, 1);
      let gx = r.apart * 9 * sx + r.along * 1.6 * ax * by + r.together * 0.9 * cx * by;
      let gy = r.apart * 9 * sy + r.along * 1.6 * ay * by + r.together * 0.9 * cy * by;
      let gz = r.apart * 9 * sz + r.along * 1.6 * az * by + r.together * 0.9 * cz * by;
      // They keep to the neighbourhood of the roost, and neither land nor leave.
      const out = Math.hypot(x[k]!, x[k + 2]!);
      if (out > r.range) {
        const w = (0.35 * (out - r.range)) / out;
        gx -= x[k]! * w;
        gz -= x[k + 2]! * w;
      }
      gy += 0.05 * (32 - x[k + 1]!) + (x[k + 1]! < 14 ? 0.8 * (14 - x[k + 1]!) : 0);
      // Birds would rather fly level than climb or dive.
      gy -= 0.35 * v[k + 1]!;
      if (f) {
        const [dx, dy, dz] = [x[k]! - f.x[0], x[k + 1]! - f.x[1], x[k + 2]! - f.x[2]];
        const d = Math.hypot(dx, dy, dz);
        if (d < 13) {
          const w = (40 * (1 - d / 13)) / d;
          gx += dx * w;
          gy += dy * w;
          gz += dz * w;
          scattered++;
        }
      }
      // As hard as a bird can turn, and no harder.
      const g = Math.hypot(gx, gy, gz);
      const most = f && scattered ? r.turn * 1.5 : r.turn;
      const cut = g > most ? most / g : 1;
      a[k] = gx * cut;
      a[k + 1] = gy * cut;
      a[k + 2] = gz * cut;
    }
    this.scattered = scattered;
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      for (let q = 0; q < 3; q++) v[k + q]! += a[k + q]! * dt;
      const s = Math.hypot(v[k]!, v[k + 1]!, v[k + 2]!) || 1;
      // Speed drifts back to the one they like.
      const w = 1 + ((r.speed - s) / s) * Math.min(1, dt * 2.2);
      for (let q = 0; q < 3; q++) {
        v[k + q]! *= w;
        x[k + q]! += v[k + q]! * dt;
      }
    }
    if (f) this.hunt(dt, r);
  }
  /** The falcon circles up, picks the thick of the flock, and goes through it. */
  private hunt(dt: number, r: Rules): void {
    const f = this.falcon!;
    const m = this.middle();
    f.rest -= dt;
    let aim: [number, number, number];
    if (f.rest > 0) {
      const t = this.time * 0.5;
      aim = [m[0] + 34 * Math.cos(t), m[1] + 18, m[2] + 34 * Math.sin(t)];
    } else {
      aim = [m[0], m[1], m[2]];
      if (Math.hypot(f.x[0] - m[0], f.x[1] - m[1], f.x[2] - m[2]) < 3) {
        f.rest = 5 + 4 * this.rand();
        f.dive++;
      }
    }
    const top = f.rest > 0 ? r.speed * 1.35 : r.speed * 2.1;
    const d = Math.hypot(aim[0] - f.x[0], aim[1] - f.x[1], aim[2] - f.x[2]) || 1;
    for (let k = 0; k < 3; k++) {
      f.v[k]! += (((aim[k]! - f.x[k]!) / d) * top - f.v[k]!) * Math.min(1, dt * 1.7);
      f.x[k]! += f.v[k]! * dt;
    }
  }
  loose(): void {
    const m = this.middle();
    this.falcon = { x: [m[0] + 40, m[1] + 22, m[2]], v: [0, 0, 10], rest: 2.5, dive: 0 };
  }
  middle(): [number, number, number] {
    const m: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < this.x.length; i++) m[i % 3]! += this.x[i]! / this.n;
    return m;
  }
  /** 1 if all fly one way, 0 if every which way. */
  order(): number {
    const s = [0, 0, 0];
    for (let i = 0; i < this.n; i++) {
      const l = Math.hypot(this.v[i * 3]!, this.v[i * 3 + 1]!, this.v[i * 3 + 2]!) || 1;
      for (let k = 0; k < 3; k++) s[k]! += this.v[i * 3 + k]! / l / this.n;
    }
    return Math.hypot(...s);
  }
  /** How many groups there are, birds within a few metres being together, and the share in the largest. */
  groups(reach = 4.5): { count: number; largest: number } {
    this.index();
    const mark = new Int32Array(this.n).fill(-1);
    const who = new Int32Array(80);
    const how = new Float32Array(80);
    let count = 0;
    let largest = 0;
    for (let s = 0; s < this.n; s++) {
      if (mark[s]! >= 0) continue;
      const stack = [s];
      mark[s] = count;
      let size = 0;
      while (stack.length) {
        const i = stack.pop()!;
        size++;
        const m = this.neighbours(i, 0, reach, who, how);
        for (let q = 0; q < m; q++) {
          if (mark[who[q]!]! >= 0) continue;
          mark[who[q]!] = count;
          stack.push(who[q]!);
        }
      }
      largest = Math.max(largest, size);
      count++;
    }
    return { count, largest: largest / this.n };
  }
}
