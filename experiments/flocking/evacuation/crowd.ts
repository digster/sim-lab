// A crowd leaving, by social forces (Helbing, Farkas and Vicsek, 2000). Each
// person walks where they want to go, at the speed they want, and is pushed:
// a little by everyone near, since nobody likes to be crowded; and, where
// bodies touch, as hard as bodies push and with the rubbing of shoulder on
// shoulder. That rubbing is what blocks doors.

import { clamp, random } from "../shared/kit.ts";

export interface Wall {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}
export interface Place {
  name: string;
  w: number;
  h: number;
  walls: Wall[];
  /** Openings: people who come to one are out. */
  exits: Wall[];
  /** Where people may stand at the start. */
  start(x: number, y: number): boolean;
}
export interface Pillar {
  x: number;
  y: number;
  r: number;
}
/** Newtons, metres, and Helbing's own values for bodies of 80 kg. */
const A = 2000;
const B = 0.08;
const BODY = 1.2e5;
const RUB = 2.4e5;
const MASS = 80;
const TAU = 0.5;
/** Pressed harder than this round the body (N/m) for a second or so, a person is hurt, and does not get up. */
export const HURT = 1600;
const CELL = 0.8;
/** Side of a square of the map of ways out (m). */
export const STEP = 0.25;

export class Crowd {
  readonly place: Place;
  readonly n: number;
  x: Float64Array;
  y: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  r: Float64Array;
  /** 1 still in, 0 out, 2 hurt. */
  state: Uint8Array;
  /** Pressure round each body (N/m). */
  press: Float64Array;
  /** The same, averaged over the last second. */
  strain: Float64Array;
  pillars: Pillar[];
  time = 0;
  out = 0;
  hurt = 0;
  /** When each got out (s). */
  exits: number[] = [];
  /** Metres to the nearest way out from each square, and the grid's size. */
  far: Float32Array;
  readonly gw: number;
  readonly gh: number;
  private head: Int32Array;
  private next: Int32Array;
  private readonly bw: number;
  private readonly bh: number;

  constructor(place: Place, n: number, pillars: Pillar[] = [], seed = 1) {
    this.place = place;
    this.pillars = pillars;
    const rand = random(seed);
    const xs: number[] = [];
    const ys: number[] = [];
    const rs: number[] = [];
    for (let k = 0; xs.length < n && k < n * 400; k++) {
      const r = 0.25 + 0.07 * rand();
      const x = rand() * place.w;
      const y = rand() * place.h;
      if (!place.start(x, y) || pillars.some((p) => Math.hypot(p.x - x, p.y - y) < p.r + r)) continue;
      if (place.walls.some((w) => span(w, x, y)[0] < r) || xs.some((q, i) => Math.hypot(q - x, ys[i]! - y) < r + rs[i]!)) continue;
      xs.push(x);
      ys.push(y);
      rs.push(r);
    }
    this.n = xs.length;
    this.x = Float64Array.from(xs);
    this.y = Float64Array.from(ys);
    this.r = Float64Array.from(rs);
    this.vx = new Float64Array(this.n);
    this.vy = new Float64Array(this.n);
    this.press = new Float64Array(this.n);
    this.strain = new Float64Array(this.n);
    this.state = new Uint8Array(this.n).fill(1);
    this.gw = Math.ceil(place.w / STEP) + 1;
    this.gh = Math.ceil(place.h / STEP) + 1;
    this.far = new Float32Array(this.gw * this.gh);
    this.bw = Math.ceil(place.w / CELL) + 1;
    this.bh = Math.ceil(place.h / CELL) + 1;
    this.head = new Int32Array(this.bw * this.bh);
    this.next = new Int32Array(this.n);
    this.survey();
  }
  /** Works out how far it is from everywhere to the nearest exit, round walls and pillars (Dijkstra's method). */
  survey(): void {
    const { gw, gh, far, place, pillars } = this;
    far.fill(Infinity);
    const shut = new Uint8Array(gw * gh);
    for (let j = 0; j < gh; j++) {
      for (let i = 0; i < gw; i++) {
        const [x, y] = [i * STEP, j * STEP];
        if (place.walls.some((w) => span(w, x, y)[0] < 0.2) || pillars.some((p) => Math.hypot(p.x - x, p.y - y) < p.r + 0.2)) shut[j * gw + i] = 1;
      }
    }
    // Buckets a tenth of a metre deep do for a queue.
    const queue: number[][] = [];
    const push = (i: number, d: number): void => {
      far[i] = d;
      (queue[Math.floor(d * 10)] ??= []).push(i);
    };
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) if (!shut[j * gw + i] && place.exits.some((e) => span(e, i * STEP, j * STEP)[0] < STEP * 0.75)) push(j * gw + i, 0);
    for (let b = 0; b < queue.length; b++) {
      for (let q = 0; q < (queue[b]?.length ?? 0); q++) {
        const i = queue[b]![q]!;
        if (Math.floor(far[i]! * 10) !== b) continue;
        const x = i % gw;
        const y = Math.floor(i / gw);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [1, -2], [-1, 2], [-1, -2]] as const) {
          const [u, v] = [x + dx, y + dy];
          if (u < 0 || v < 0 || u >= gw || v >= gh) continue;
          const k = v * gw + u;
          // A knight's move may not jump a corner.
          if (shut[k] || (Math.abs(dx) + Math.abs(dy) === 3 && (shut[(y + Math.trunc(dy / 2)) * gw + x + Math.trunc(dx / 2)] || shut[(y + Math.sign(dy)) * gw + x + Math.sign(dx)]))) continue;
          const d = far[i]! + STEP * Math.hypot(dx, dy);
          if (d < far[k]! - 1e-6) push(k, d);
        }
      }
    }
  }
  /** The way to go from a place: down the slope of the distances round it. */
  way(x: number, y: number): [number, number] {
    const { gw, gh, far } = this;
    const i = clamp(Math.round(x / STEP), 1, gw - 2);
    const j = clamp(Math.round(y / STEP), 1, gh - 2);
    let best = Infinity;
    let [bx, by] = [0, 0];
    for (let b = -2; b <= 2; b++) {
      for (let a = -2; a <= 2; a++) {
        const [u, v] = [i + a, j + b];
        if ((a === 0 && b === 0) || u < 0 || v < 0 || u >= gw || v >= gh) continue;
        const d = far[v * gw + u]! + Math.hypot(u * STEP - x, v * STEP - y);
        if (d < best) [best, bx, by] = [d, u * STEP - x, v * STEP - y];
      }
    }
    // At an exit: straight on out.
    const e = this.place.exits.find((q) => span(q, x, y)[0] < 0.8);
    if (e) {
      const s = span(e, x, y);
      [bx, by] = [-s[1], -s[2]];
    }
    const l = Math.hypot(bx, by) || 1;
    return [bx / l, by / l];
  }

  step(dt: number, wish: number): void {
    const { n, x, y, vx, vy, r, state, press, head, next, bw, bh } = this;
    head.fill(-1);
    for (let i = 0; i < n; i++) {
      if (state[i] === 0) continue;
      const c = clamp(Math.floor(y[i]! / CELL), 0, bh - 1) * bw + clamp(Math.floor(x[i]! / CELL), 0, bw - 1);
      next[i] = head[c]!;
      head[c] = i;
    }
    const fx = new Float64Array(n);
    const fy = new Float64Array(n);
    press.fill(0);
    /** The push on i from something at a gap `g` (negative: touching) in direction (ox, oy) away from it, sliding by at speed `s`. */
    const push = (i: number, g: number, ox: number, oy: number, s: number): number => {
      const touch = Math.max(0, -g);
      const f = A * Math.exp(Math.min(g, 0.05) === g && g < -0.1 ? 0.1 / B : -g / B) + BODY * touch;
      const t = clamp(RUB * touch * s, -4e3, 4e3);
      fx[i]! += f * ox - t * oy;
      fy[i]! += f * oy + t * ox;
      return BODY * touch;
    };
    for (let i = 0; i < n; i++) {
      if (state[i] !== 1) continue;
      const [ex, ey] = this.way(x[i]!, y[i]!);
      fx[i]! += (MASS * (wish * ex - vx[i]!)) / TAU;
      fy[i]! += (MASS * (wish * ey - vy[i]!)) / TAU;
      let squeezed = 0;
      const cx = Math.floor(x[i]! / CELL);
      const cy = Math.floor(y[i]! / CELL);
      for (let b = Math.max(0, cy - 1); b <= Math.min(bh - 1, cy + 1); b++) {
        for (let a = Math.max(0, cx - 1); a <= Math.min(bw - 1, cx + 1); a++) {
          for (let j = head[b * bw + a]!; j >= 0; j = next[j]!) {
            if (j === i) continue;
            const dx = x[i]! - x[j]!;
            const dy = y[i]! - y[j]!;
            const d = Math.hypot(dx, dy) || 1e-6;
            const g = d - r[i]! - r[j]!;
            if (g > 0.5) continue;
            const [ox, oy] = [dx / d, dy / d];
            // How fast the other slides past, along the line between them turned a quarter.
            const s = (vx[j]! - vx[i]!) * -oy + (vy[j]! - vy[i]!) * ox;
            squeezed += push(i, g, ox, oy, s);
          }
        }
      }
      for (const w of this.place.walls) {
        const [d, ox, oy] = span(w, x[i]!, y[i]!);
        if (d - r[i]! < 0.5) squeezed += push(i, d - r[i]!, ox, oy, -(vx[i]! * -oy + vy[i]! * ox));
      }
      for (const p of this.pillars) {
        const dx = x[i]! - p.x;
        const dy = y[i]! - p.y;
        const d = Math.hypot(dx, dy) || 1e-6;
        if (d - p.r - r[i]! < 0.5) squeezed += push(i, d - p.r - r[i]!, dx / d, dy / d, -(vx[i]! * (-dy / d) + vy[i]! * (dx / d)));
      }
      press[i] = squeezed / (2 * Math.PI * r[i]!);
      this.strain[i]! += (press[i]! - this.strain[i]!) * dt;
    }
    for (let i = 0; i < n; i++) {
      if (state[i] !== 1) continue;
      vx[i]! += (fx[i]! / MASS) * dt;
      vy[i]! += (fy[i]! / MASS) * dt;
      const v = Math.hypot(vx[i]!, vy[i]!);
      const most = Math.max(5, wish);
      if (v > most) {
        vx[i]! *= most / v;
        vy[i]! *= most / v;
      }
      const [px, py] = [x[i]!, y[i]!];
      x[i]! += vx[i]! * dt;
      y[i]! += vy[i]! * dt;
      if (this.place.exits.some((e) => crosses(px, py, x[i]!, y[i]!, e))) {
        state[i] = 0;
        this.out++;
        this.exits.push(this.time);
      } else if (this.strain[i]! > HURT && this.crushes) {
        state[i] = 2;
        this.hurt++;
      }
    }
    this.time += dt;
  }
  /** Whether people can be hurt; those who are lie where they fell. */
  crushes = false;
}
/** From a wall to a place: how far, and which way. */
export function span(w: Wall, x: number, y: number): [number, number, number] {
  const dx = w.bx - w.ax;
  const dy = w.by - w.ay;
  const t = clamp(((x - w.ax) * dx + (y - w.ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  const ox = x - w.ax - dx * t;
  const oy = y - w.ay - dy * t;
  const d = Math.hypot(ox, oy) || 1e-6;
  return [d, ox / d, oy / d];
}
/** Whether a step crosses an opening. */
function crosses(ax: number, ay: number, bx: number, by: number, e: Wall): boolean {
  const side = (px: number, py: number, qx: number, qy: number, x: number, y: number): number => (qx - px) * (y - py) - (qy - py) * (x - px);
  const s1 = side(e.ax, e.ay, e.bx, e.by, ax, ay);
  const s2 = side(e.ax, e.ay, e.bx, e.by, bx, by);
  const s3 = side(ax, ay, bx, by, e.ax, e.ay);
  const s4 = side(ax, ay, bx, by, e.bx, e.by);
  return s1 * s2 < 0 && s3 * s4 < 0;
}

const wall = (ax: number, ay: number, bx: number, by: number): Wall => ({ ax, ay, bx, by });
/** A room with doors in its right-hand wall. */
export function room(width: number, doors: number): Place {
  const [w, h] = [18, 13];
  const walls = [wall(1, 1, 15, 1), wall(1, 1, 1, h - 1), wall(1, h - 1, 15, h - 1)];
  const exits: Wall[] = [];
  let y = 1;
  for (let k = 0; k < doors; k++) {
    const mid = 1 + ((h - 2) * (k + 0.5)) / doors;
    walls.push(wall(15, y, 15, mid - width / 2));
    // The jambs have some depth, so that a door is a short passage.
    walls.push(wall(15, mid - width / 2, 15.4, mid - width / 2), wall(15, mid + width / 2, 15.4, mid + width / 2));
    exits.push(wall(15.35, mid - width / 2, 15.35, mid + width / 2));
    y = mid + width / 2;
  }
  walls.push(wall(15, y, 15, h - 1));
  return { name: "room", w, h, walls, exits, start: (x, q) => x > 1.4 && x < 13.6 && q > 1.4 && q < h - 1.4 };
}
/** A block of a stadium's stand from above: rows of seats, two stairways, and passages out at the back. */
export function stand(width: number): Place {
  const [w, h] = [26, 17];
  const walls = [wall(1, 1, w - 1, 1), wall(1, 1, 1, h - 1), wall(w - 1, 1, w - 1, h - 1)];
  const exits: Wall[] = [];
  let x = 1;
  for (const mid of [w * 0.31, w * 0.69]) {
    walls.push(wall(x, h - 1, mid - width / 2, h - 1), wall(mid - width / 2, h - 1, mid - width / 2, h - 0.5), wall(mid + width / 2, h - 1, mid + width / 2, h - 0.5));
    exits.push(wall(mid - width / 2, h - 0.55, mid + width / 2, h - 0.55));
    x = mid + width / 2;
  }
  walls.push(wall(x, h - 1, w - 1, h - 1));
  // Seat backs: three runs a row, with the stairways between them.
  const gaps = [w * 0.31, w * 0.69];
  for (let k = 0; k < 12; k++) {
    const y = 2 + k;
    walls.push(wall(1.9, y, gaps[0]! - 0.95, y), wall(gaps[0]! + 0.95, y, gaps[1]! - 0.95, y), wall(gaps[1]! + 0.95, y, w - 1.9, y));
  }
  return { name: "stand", w, h, walls, exits, start: (px, y) => y > 1.3 && y < 13.7 && px > 1.4 && px < w - 1.4 && Math.min(Math.abs(px - gaps[0]!), Math.abs(px - gaps[1]!)) > 1.1 };
}
