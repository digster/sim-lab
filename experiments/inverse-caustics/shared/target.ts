// The picture wanted on the wall: a drawing in light, N × N, brightest 1 and
// darkest 0, and what the glass can be asked for: no glass can make a wall
// quite black (all the light has to land somewhere, and a perfectly dark
// patch would need a tear), so a little light is left everywhere, and the
// whole is scaled to the light there is.

import { N } from "./optics.ts";

const smooth = (d: number, w = 0.012): number => Math.max(0, Math.min(1, 0.5 - d / w));
const disc = (x: number, y: number, r: number): number => Math.hypot(x, y) - r;
const segment = (x: number, y: number, ax: number, ay: number, bx: number, by: number): number => {
  const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
  return Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t);
};

/** Pictures by formula: x to the right and y up, from −0.5 to 0.5. */
const PICTURES: Record<string, (x: number, y: number) => number> = {
  Cat(x, y) {
    const ear = (s: number): number => Math.max((s * x - 0.12) * 0.94 + (y - 0.36) * 0.34, -(s * x - 0.12) * 0.86 + (y - 0.36) * 0.5, -(y - 0.05));
    const head = Math.min(disc(x, (y + 0.04) * 1.12, 0.27), ear(1), ear(-1));
    let v = smooth(head);
    for (const s of [-1, 1]) {
      v *= 1 - smooth(disc((x - s * 0.11) * 1.5, y - 0.02, 0.055)) * 0.97;
      v = Math.max(v, smooth(disc(x - s * 0.1, y - 0.045, 0.015)));
      for (const t of [-0.02, 0.03]) v = Math.max(v, 0.8 * smooth(segment(s * x, y, 0.16, -0.12 + t, 0.42, -0.14 + 2.6 * t) - 0.006));
      v *= 1 - smooth(Math.abs(disc(x - s * 0.04, y + 0.115, 0.04)) - 0.006 + (y > -0.115 ? 1 : 0));
    }
    return v * (1 - smooth(disc(x, (y + 0.085) * 1.3, 0.028)));
  },
  Star(x, y) {
    // The edge runs straight from a tip (radius 0.4) to a notch (0.16), 36° on.
    const half = Math.PI / 5;
    const a = Math.atan2(x, y) + 10 * half;
    const f = Math.abs(((a + half) % (2 * half)) - half);
    const edge = (0.4 * 0.16 * Math.sin(half)) / (0.4 * Math.sin(f) + 0.16 * Math.sin(half - f));
    return smooth((Math.hypot(x, y) - edge) * 0.6);
  },
  Spiral(x, y) {
    const r = Math.hypot(x, y);
    const a = Math.atan2(y, x);
    const arm = 0.5 + 0.5 * Math.cos(2 * (a - 5.2 * Math.log(r + 0.04)));
    return Math.min(1, (0.15 + 0.85 * arm ** 2) * Math.exp(-((r / 0.27) ** 2)) + Math.exp(-((r / 0.05) ** 2)));
  },
  Rings(x, y) {
    const r = Math.hypot(x, y);
    return r > 0.44 ? 0 : 0.5 + 0.5 * Math.cos(r * 70);
  },
  "Sim Lab"(x, y) {
    // Seven letters from strokes on a 3 × 5 grid each.
    const strokes: Record<string, number[][]> = {
      S: [[2, 4, 0, 4], [0, 4, 0, 2], [0, 2, 2, 2], [2, 2, 2, 0], [2, 0, 0, 0]],
      I: [[1, 0, 1, 4]],
      M: [[0, 0, 0, 4], [0, 4, 1, 2], [1, 2, 2, 4], [2, 4, 2, 0]],
      L: [[0, 4, 0, 0], [0, 0, 2, 0]],
      A: [[0, 0, 1, 4], [1, 4, 2, 0], [0.5, 1.6, 1.5, 1.6]],
      B: [[0, 0, 0, 4], [0, 4, 1.6, 4], [1.6, 4, 1.6, 2.2], [0, 2.1, 2, 2.1], [2, 2.1, 2, 0], [2, 0, 0, 0]],
    };
    let d = 1;
    for (const [word, y0] of [["SIM", 0.06], ["LAB", -0.36]] as const) {
      [...word].forEach((c, n) => {
        for (const [ax, ay, bx, by] of strokes[c]!) d = Math.min(d, segment(x, y, -0.36 + n * 0.28 + ax! * 0.08, y0 + ay! * 0.075, -0.36 + n * 0.28 + bx! * 0.08, y0 + by! * 0.075));
      });
    }
    return smooth(d - 0.024);
  },
};
export const NAMES = Object.keys(PICTURES);

/** A named picture, rows from the bottom. */
export function picture(name: string): Float32Array {
  const f = PICTURES[name] ?? PICTURES.Cat!;
  const out = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) out[j * N + i] = f((i + 0.5) / N - 0.5, (j + 0.5) / N - 0.5);
  return out;
}

/** The picture as light: lifted off black by `dark`, and scaled so that it uses exactly the light the glass passes on. */
export function demand(image: Float32Array, dark: number): Float32Array {
  const out = new Float32Array(N * N);
  let sum = 0;
  for (let k = 0; k < out.length; k++) sum += out[k] = dark + (1 - dark) * image[k]!;
  for (let k = 0; k < out.length; k++) out[k] = (out[k]! * out.length) / sum;
  return out;
}

/** Reads a picture between its pixels (coordinates 0..1), its rim carried outwards. */
export function sample(g: Float32Array, x: number, y: number): number {
  const u = Math.max(0, Math.min(N - 1.001, x * N - 0.5));
  const v = Math.max(0, Math.min(N - 1.001, y * N - 0.5));
  const i = Math.floor(u);
  const j = Math.floor(v);
  const a = u - i;
  const b = v - j;
  const k = j * N + i;
  return (g[k]! * (1 - a) + g[k + 1]! * a) * (1 - b) + (g[k + N]! * (1 - a) + g[k + N + 1]! * a) * b;
}
