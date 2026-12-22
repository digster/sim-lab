// The scene all four are to rebuild, and the camera that takes its pictures.
//
// None of them ever sees this file's shapes: only photographs, and where each
// was taken from. The scene is made to be hard in different ways. The ball is
// polished, so it looks different from every side; the plant's leaves are
// thinner than a pixel; the plinth is large and nearly plain.

import { random } from "./kit.ts";

export type V3 = [number, number, number];
/** What lies behind everything, as light. */
const ROOM: V3 = [0.022, 0.026, 0.036];
/** Light to the numbers in a photograph, and what the background comes out as: the same dull blue in every picture. */
export const developed = (v: number): number => Math.min(1, Math.max(0, v)) ** (1 / 2.2);
export const BACKGROUND: V3 = [developed(ROOM[0]), developed(ROOM[1]), developed(ROOM[2])];

// ---------------------------------------------------------------- the shapes

interface Leaf {
  a: V3;
  b: V3;
  c: V3;
}
const LEAVES: Leaf[] = (() => {
  const rand = random(12);
  return Array.from({ length: 13 }, (_, i): Leaf => {
    const turn = i * 2.4;
    const lean = 0.18 + 0.5 * rand();
    const tall = 0.62 + 0.5 * rand();
    const [x, z] = [Math.cos(turn), Math.sin(turn)];
    return { a: [0.05 * x - 0.05, 0.42, 0.05 * z - 0.42], b: [0.25 * lean * x - 0.05, 0.42 + tall * 0.7, 0.25 * lean * z - 0.42], c: [lean * x - 0.05, 0.42 + tall * (1 - 0.5 * lean), lean * z - 0.42] };
  });
})();
const BOX_TURN = 0.55;
const [BC, BS] = [Math.cos(BOX_TURN), Math.sin(BOX_TURN)];
const BOX: V3 = [-0.62, 0.31, 0.38];
const BALL: V3 = [0.52, 0.36, 0.42];
const POT: V3 = [-0.05, 0.21, -0.42];

/** Every leaf as two straight pieces, their numbers in one row: start, way, one over the way's length squared. */
const PIECES = Float64Array.from(
  LEAVES.flatMap(({ a, b, c }) =>
    [[a, b], [b, c]].flatMap(([p, q]) => {
      const d = [q![0] - p![0], q![1] - p![1], q![2] - p![2]] as const;
      return [...p!, ...d, 1 / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2)];
    }),
  ),
);
/** Distance to the nearest surface, and (in `which`) whose it is: 0 plinth, 1 ball, 2 box, 3 pot, 4 leaf, 5 ring. */
let which = 0;
export function distance(x: number, y: number, z: number): number {
  // Written out with square roots: this runs a hundred million times, and Math.hypot is slow.
  const r = Math.sqrt(x * x + z * z);
  // The plinth: a round slab with softened edges.
  let p = r - 1.22;
  let q = Math.abs(y + 0.09) - 0.06;
  let best = (p > 0 && q > 0 ? Math.sqrt(p * p + q * q) : Math.max(p, q)) - 0.03;
  which = 0;
  let [dx, dy, dz] = [x - BALL[0], y - BALL[1], z - BALL[2]];
  let d = Math.sqrt(dx * dx + dy * dy + dz * dz) - 0.36;
  if (d < best) {
    best = d;
    which = 1;
  }
  dx = x - BOX[0];
  dz = z - BOX[2];
  const u = Math.abs(dx * BC + dz * BS) - 0.27;
  const w = Math.abs(-dx * BS + dz * BC) - 0.27;
  const v = Math.abs(y - BOX[1]) - 0.28;
  const [u0, v0, w0] = [Math.max(u, 0), Math.max(v, 0), Math.max(w, 0)];
  d = Math.sqrt(u0 * u0 + v0 * v0 + w0 * w0) + Math.min(Math.max(u, v, w), 0) - 0.03;
  if (d < best) {
    best = d;
    which = 2;
  }
  // A pot, wider at the top, filled nearly to its rim.
  dx = x - POT[0];
  dz = z - POT[2];
  const pr = Math.sqrt(dx * dx + dz * dz);
  d = Math.max((pr - 0.2 - 0.16 * Math.min(1, Math.max(0, y / 0.42))) * 0.93, Math.abs(y - POT[1]) - 0.21);
  if (d < best) {
    best = d;
    which = 3;
  }
  // A ring leaning on the box.
  dx = x + 0.1;
  dy = y - 0.24;
  dz = z - 0.72;
  p = dy * 0.96 + dz * 0.28;
  q = -dy * 0.28 + dz * 0.96;
  p = Math.sqrt(dx * dx + p * p) - 0.2;
  d = Math.sqrt(p * p + q * q) - 0.05;
  if (d < best) {
    best = d;
    which = 5;
  }
  // Leaves, but only near the plant.
  dx = x - POT[0];
  dy = y - 0.95;
  dz = z - POT[2];
  d = Math.sqrt(dx * dx + dy * dy + dz * dz) - 0.85;
  if (d > 0.15) return Math.min(best, d);
  for (let i = 0; i < PIECES.length; i += 7) {
    dx = x - PIECES[i]!;
    dy = y - PIECES[i + 1]!;
    dz = z - PIECES[i + 2]!;
    const [ex, ey, ez] = [PIECES[i + 3]!, PIECES[i + 4]!, PIECES[i + 5]!];
    const t = Math.min(1, Math.max(0, (dx * ex + dy * ey + dz * ez) * PIECES[i + 6]!));
    dx -= ex * t;
    dy -= ey * t;
    dz -= ez * t;
    // The outer half runs to a point.
    d = Math.sqrt(dx * dx + dy * dy + dz * dz) - (i % 14 === 0 ? 0.022 : 0.022 * (1 - 0.8 * t));
    if (d < best) {
      best = d;
      which = 4;
    }
  }
  return best;
}
const LIGHT: V3 = [0.48, 0.77, 0.42];
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

function paint(id: number, x: number, y: number, z: number): V3 {
  if (id === 0) {
    // Oak: rings round a middle far off, with streaks.
    const g = Math.sin(16 * Math.hypot(x + 2.5, z * 0.35 + 0.4) + 2 * Math.sin(3 * z)) * 0.5 + 0.5;
    const k = 0.72 + 0.28 * g;
    return [0.62 * k, 0.46 * k, 0.3 * k];
  }
  if (id === 1) return [0.62, 0.05, 0.06];
  if (id === 2) {
    // Squares of four colours, as on a toy.
    const [bx, bz] = [x - BOX[0], z - BOX[2]];
    const [u, v, w] = [bx * BC + bz * BS, y - BOX[1], -bx * BS + bz * BC];
    const n = [Math.abs(u), Math.abs(v), Math.abs(w)];
    const [p, q] = n[0]! > n[1]! && n[0]! > n[2]! ? [v, w] : n[1]! > n[2]! ? [u, w] : [u, v];
    const [i, j] = [Math.floor((p + 0.3) / 0.15), Math.floor((q + 0.3) / 0.15)];
    return ([[0.9, 0.78, 0.2], [0.12, 0.35, 0.62], [0.88, 0.86, 0.8], [0.78, 0.32, 0.16]] as V3[])[((i * 3 + j * 5) % 4 + 4) % 4]!;
  }
  if (id === 3) return y > 0.4 ? [0.12, 0.08, 0.05] : Math.abs(y - 0.3) < 0.035 ? [0.9, 0.85, 0.75] : [0.66, 0.34, 0.22];
  if (id === 4) return [0.16 + 0.12 * y, 0.42 + 0.1 * y, 0.14];
  return Math.sin(12 * Math.atan2(y - 0.24, x + 0.1)) > 0 ? [0.15, 0.62, 0.58] : [0.92, 0.9, 0.85];
}
function march(o: V3, d: V3, far: number): number {
  let t = 0;
  for (let i = 0; i < 90 && t < far; i++) {
    const s = distance(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t);
    if (s < 0.0008) return t;
    t += s;
  }
  return Infinity;
}
/** Light coming back along a ray, and how far off what it hit is. */
export function look(o: V3, d: V3, bounces = 1): { colour: V3; depth: number } {
  // Straight to the ball round everything.
  const b = o[0] * d[0] + (o[1] - 0.6) * d[1] + o[2] * d[2];
  const c = o[0] ** 2 + (o[1] - 0.6) ** 2 + o[2] ** 2 - 1.7 ** 2;
  const h = b * b - c;
  if (h < 0) return { colour: ROOM, depth: Infinity };
  const from = Math.max(0, -b - Math.sqrt(h));
  const s = march([o[0] + d[0] * from, o[1] + d[1] * from, o[2] + d[2] * from], d, 2 * Math.sqrt(h) + 0.01);
  if (s === Infinity) return { colour: ROOM, depth: Infinity };
  const t = from + s;
  const [x, y, z] = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
  distance(x, y, z);
  const id = which;
  const e = 0.0015;
  let n: V3 = [distance(x + e, y, z) - distance(x - e, y, z), distance(x, y + e, z) - distance(x, y - e, z), distance(x, y, z + e) - distance(x, y, z - e)];
  const l = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1;
  n = [n[0] / l, n[1] / l, n[2] / l];
  const lit = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
  const out: V3 = [x + n[0] * 0.006, y + n[1] * 0.006, z + n[2] * 0.006];
  const sun = lit > 0 && march(out, LIGHT, 2.6) === Infinity ? lit : 0;
  // How open it lies: a few steps outwards (Quilez's ambient occlusion).
  let open = 1;
  for (let i = 1; i <= 3; i++) open -= (0.09 * i - Math.max(0, distance(x + n[0] * 0.09 * i, y + n[1] * 0.09 * i, z + n[2] * 0.09 * i))) * (1.9 / i / i);
  open = clamp01(open);
  const p = paint(id, x, y, z);
  const sky = 0.32 + 0.14 * n[1];
  const colour: V3 = [p[0] * (sun * 0.98 + sky * open), p[1] * (sun * 0.94 + sky * open), p[2] * (sun * 0.86 + sky * 1.08 * open)];
  // Polish: the lamp's reflection, and on the ball the room's.
  const k = 2 * (d[0] * n[0] + d[1] * n[1] + d[2] * n[2]);
  const r: V3 = [d[0] - k * n[0], d[1] - k * n[1], d[2] - k * n[2]];
  const gleam = Math.max(0, r[0] * LIGHT[0] + r[1] * LIGHT[1] + r[2] * LIGHT[2]);
  if (id === 1) {
    const f = 0.10 + 0.9 * (1 + k / 2) ** 5;
    const m = bounces > 0 ? look(out, r, bounces - 1).colour : ROOM;
    // Two windows and a pale ceiling, seen only in the ball.
    const window_ = r[1] > 0.25 && Math.abs(Math.atan2(r[0], r[2]) + 1.2) % 1.1 < 0.5 && r[1] < 0.75 ? 1.6 : 0;
    const room = m === ROOM ? [0.16 + 0.5 * Math.max(0, r[1]) + window_, 0.18 + 0.5 * Math.max(0, r[1]) + window_, 0.22 + 0.55 * Math.max(0, r[1]) + window_] : m;
    for (let i = 0; i < 3; i++) colour[i] = colour[i]! * (1 - f) + room[i]! * f + (sun > 0 ? 1.6 * gleam ** 90 : 0);
  } else if (id === 5 || id === 3) for (let i = 0; i < 3; i++) colour[i]! += sun > 0 ? 0.22 * gleam ** 24 : 0;
  return { colour: [clamp01(colour[0]), clamp01(colour[1]), clamp01(colour[2])], depth: t };
}

// ---------------------------------------------------------------- the camera

/** A camera: where it stands, its three directions (right, down, ahead), how many pixels a unit at distance 1 covers, and its picture's size. */
export interface Camera {
  at: V3;
  right: V3;
  down: V3;
  ahead: V3;
  focal: number;
  w: number;
  h: number;
}
export function cameraAt(at: V3, target: V3, focal: number, w: number, h: number): Camera {
  let a: V3 = [target[0] - at[0], target[1] - at[1], target[2] - at[2]];
  const l = Math.hypot(...a);
  a = [a[0] / l, a[1] / l, a[2] / l];
  // Right: across what is ahead and what is up.
  const s = Math.hypot(a[0], a[2]) || 1;
  const right: V3 = [-a[2] / s, 0, a[0] / s];
  const down: V3 = [a[1] * right[2] - a[2] * right[1], a[2] * right[0] - a[0] * right[2], a[0] * right[1] - a[1] * right[0]];
  return { at, right, down, ahead: a, focal, w, h };
}
/** The direction through a pixel's middle (length one). */
export function through(c: Camera, x: number, y: number): V3 {
  const [u, v] = [(x + 0.5 - c.w / 2) / c.focal, (y + 0.5 - c.h / 2) / c.focal];
  const d: V3 = [c.ahead[0] + u * c.right[0] + v * c.down[0], c.ahead[1] + u * c.right[1] + v * c.down[1], c.ahead[2] + u * c.right[2] + v * c.down[2]];
  const l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
  return [d[0] / l, d[1] / l, d[2] / l];
}
/** Where a point falls in the picture (pixels) and how far ahead it lies. */
export function onto(c: Camera, p: ArrayLike<number>, i = 0): V3 {
  const [x, y, z] = [p[i]! - c.at[0], p[i + 1]! - c.at[1], p[i + 2]! - c.at[2]];
  const a = x * c.ahead[0] + y * c.ahead[1] + z * c.ahead[2];
  return [(c.focal * (x * c.right[0] + y * c.right[1] + z * c.right[2])) / a + c.w / 2, (c.focal * (x * c.down[0] + y * c.down[1] + z * c.down[2])) / a + c.h / 2, a];
}

// ---------------------------------------------------------------- the pictures

export interface Photo {
  camera: Camera;
  /** Red, green and blue as on a screen, 0 to 1, row by row from the top. */
  rgb: Float32Array<ArrayBuffer>;
}
export const TARGET: V3 = [0, 0.42, 0];
/** Where to take the pictures from: three rings round the scene, and four places between them kept back for judging. */
export function rounds(count: number, w: number, h: number): { taken: Camera[]; kept: Camera[] } {
  const focal = w * 1.15;
  const at = (turn: number, up: number, far = 3.6): V3 => [far * Math.sin(turn) * Math.cos(up), TARGET[1] + far * Math.sin(up), far * Math.cos(turn) * Math.cos(up)];
  const ring = Math.ceil(count / 3);
  const taken = Array.from({ length: count }, (_, i) => cameraAt(at(((Math.floor(i / 3) + (i % 3) / 3) * 2 * Math.PI) / ring, [0.14, 0.48, 0.92][i % 3]!), TARGET, focal, w, h));
  const kept = [0.3, 1.9, 3.5, 5.1].map((t, i) => cameraAt(at(t, [0.3, 0.7, 0.35, 0.62][i]!, 3.4), TARGET, focal, w, h));
  return { taken, kept };
}
/** Takes one row of a picture: two rays to a pixel, corner to corner, and the other two corners where those disagree. */
export function expose(p: Photo, row: number): void {
  const { camera: c, rgb } = p;
  for (let x = 0; x < c.w; x++) {
    const a = look(c.at, through(c, x - 0.25, row - 0.25)).colour;
    const b = look(c.at, through(c, x + 0.25, row + 0.25)).colour;
    let sum: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > 0.06) {
      const e = look(c.at, through(c, x + 0.25, row - 0.25)).colour;
      const f = look(c.at, through(c, x - 0.25, row + 0.25)).colour;
      sum = [(sum[0] * 2 + e[0] + f[0]) / 4, (sum[1] * 2 + e[1] + f[1]) / 4, (sum[2] * 2 + e[2] + f[2]) / 4];
    }
    rgb.set([developed(sum[0]), developed(sum[1]), developed(sum[2])], (row * c.w + x) * 3);
  }
}
/** How near a picture comes to another, in decibels: 20 is poor, 30 good, 40 hard to tell apart. */
export function psnr(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i]! - b[i]!) ** 2;
  return -10 * Math.log10(Math.max(s / a.length, 1e-10));
}
