// Which way light can bounce inside a lens. Every glass surface reflects a
// little. One reflection sends light back out of the front; two send it on
// to the film, in the wrong place. A ghost is one such pair: in through the
// surfaces to `far`, back to `near`, and on to the film.

import { index, land, type P3, type Path, type Surface } from "../shared/lens.ts";

export interface Ghost {
  far: number;
  near: number;
}

/** Every pair of reflecting surfaces. */
export function ghosts(lens: Surface[]): Ghost[] {
  const glass = lens.map((f, i) => ({ i, step: Math.abs(f.n - (i ? lens[i - 1]!.n : 1)) })).filter((s) => s.step > 1e-3 && !lens[s.i]!.stop);
  return glass.flatMap((a) => glass.filter((b) => b.i < a.i).map((b) => ({ far: a.i, near: b.i })));
}

/** The share of light reflected at a face between indices n1 and n2, straight on or at an angle whose cosine is `cos`, with a quarter-wave layer of index `coat` tuned to green (0: bare glass). */
export function reflectance(n1: number, n2: number, cos: number, wave: number, coat: number): number {
  const s1 = Math.sqrt(1 - cos * cos) * n1;
  const c2 = Math.sqrt(Math.max(0, 1 - (s1 / n2) ** 2));
  const rs = (a: number, ca: number, b: number, cb: number): number => (a * ca - b * cb) / (a * ca + b * cb);
  const rp = (a: number, ca: number, b: number, cb: number): number => (b * ca - a * cb) / (b * ca + a * cb);
  if (coat <= 0) return (rs(n1, cos, n2, c2) ** 2 + rp(n1, cos, n2, c2) ** 2) / 2;
  const cc = Math.sqrt(Math.max(0, 1 - (s1 / coat) ** 2));
  // Two reflections, from the top and the bottom of the layer, meet out of step by twice the way through it.
  const phase = (4 * Math.PI * coat * (0.55 / (4 * coat)) * cc) / wave;
  const both = (a: number, b: number): number => (a * a + b * b + 2 * a * b * Math.cos(phase)) / (1 + a * a * b * b + 2 * a * b * Math.cos(phase));
  return (both(rs(n1, cos, coat, cc), rs(coat, cc, n2, c2)) + both(rp(n1, cos, coat, cc), rp(coat, cc, n2, c2))) / 2;
}

/** A ghost's ray: like `trace` in lens.ts, with the two turns. `strength` is what the two reflections leave. */
export function bounce(lens: Surface[], g: Ghost, from: P3, dir: P3, wave: number, iris: number, coat: number): Path & { strength: number } {
  const o = [...from] as P3;
  let d = [...dir] as P3;
  const points: P3[] = [];
  const z = [0];
  for (let i = 1; i < lens.length; i++) z.push(z[i - 1]! + lens[i - 1]!.t);
  const order = [...Array.from({ length: g.far + 1 }, (_, i) => i), ...Array.from({ length: g.far - g.near }, (_, i) => g.far - 1 - i), ...Array.from({ length: lens.length - 1 - g.near }, (_, i) => g.near + 1 + i)];
  let strength = 1;
  const stop = (): Path & { strength: number } => ({ points, dir: d, through: false, strength: 0 });
  for (let k = 0; k < order.length; k++) {
    const i = order[k]!;
    const f = lens[i]!;
    let t: number;
    let n: P3 = [0, 0, -1];
    if (f.r === 0) t = (z[i]! - o[2]) / d[2];
    else {
      const c = [o[0], o[1], o[2] - z[i]! - f.r] as P3;
      const b = c[0] * d[0] + c[1] * d[1] + c[2] * d[2];
      const q = b * b - (c[0] ** 2 + c[1] ** 2 + c[2] ** 2) + f.r * f.r;
      if (q < 0) return stop();
      t = d[2] > 0 === f.r > 0 ? -b - Math.sqrt(q) : -b + Math.sqrt(q);
      n = [(c[0] + d[0] * t) / f.r, (c[1] + d[1] * t) / f.r, (c[2] + d[2] * t) / f.r];
    }
    for (let a = 0; a < 3; a++) o[a] = o[a]! + d[a]! * t;
    points.push([...o]);
    if (Math.hypot(o[0], o[1]) > (f.stop ? iris : f.d / 2)) return stop();
    const front = i === 0 ? 1 : index(lens[i - 1]!.n, lens[i - 1]!.V, wave);
    const back = index(f.n, f.V, wave);
    const [n1, n2] = d[2] > 0 ? [front, back] : [back, front];
    let cos = -(d[0] * n[0] + d[1] * n[1] + d[2] * n[2]);
    if (cos < 0) {
      n = [-n[0], -n[1], -n[2]];
      cos = -cos;
    }
    if (k === g.far || k === 2 * g.far - g.near) {
      strength *= reflectance(n1, n2, cos, wave, coat);
      d = [d[0] + 2 * cos * n[0], d[1] + 2 * cos * n[1], d[2] + 2 * cos * n[2]];
      continue;
    }
    if (n1 === n2) continue;
    const e = n1 / n2;
    const q = 1 - e * e * (1 - cos * cos);
    if (q < 0) return stop();
    const m = e * cos - Math.sqrt(q);
    d = [e * d[0] + m * n[0], e * d[1] + m * n[1], e * d[2] + m * n[2]];
  }
  return { points, dir: d, through: true, strength };
}

/**
 * How bright a ghost will be: what its two reflections leave, over how far
 * it is spread out on the film. Judged from three rays close together, the
 * first of a few places on the front glass that gets through.
 */
export function brightness(lens: Surface[], g: Ghost, light: P3, iris: number, film: number, coat: number): number {
  const R = lens[0]!.d / 2;
  const e = 0.05;
  for (const [x, y] of [[0, 0], [0.35, 0], [-0.35, 0], [0, 0.35], [0, -0.35], [0.6, 0.3], [-0.6, -0.3], [0.3, -0.6], [-0.3, 0.6]] as const) {
    const run = -40 / light[2];
    const at = [[0, 0], [e, 0], [0, e]].map(([dx, dy]) => {
      const r = bounce(lens, g, [x * R + dx! + light[0] * run, y * R + dy! + light[1] * run, -40], light, 0.545, iris, coat);
      return r.through ? { p: land(lens, r, film), strength: r.strength } : null;
    });
    const [a, b, c] = at;
    if (!a || !b || !c) continue;
    const area = Math.abs((b.p[0] - a.p[0]) * (c.p[1] - a.p[1]) - (b.p[1] - a.p[1]) * (c.p[0] - a.p[0])) / (e * e);
    return a.strength / Math.max(area, 0.01);
  }
  return 0;
}

/** The part of the front glass whose light becomes this ghost: a box (middle x, y and half-sizes), found from a coarse grid of rays, or null if none gets through. Drawing only that part spends every ray where it counts. */
export function window(lens: Surface[], g: Ghost, light: P3, iris: number, coat: number): [number, number, number, number] | null {
  const R = lens[0]!.d / 2;
  const n = 6;
  const run = -40 / light[2];
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (let j = -n; j <= n; j++) {
    for (let i = -n; i <= n; i++) {
      const x = (i / n) * R;
      const y = (j / n) * R;
      if (x * x + y * y > R * R || !bounce(lens, g, [x + light[0] * run, y + light[1] * run, -40], light, 0.545, iris, coat).through) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  if (x0 > x1) return null;
  const more = R / n;
  return [(x0 + x1) / 2, (y0 + y1) / 2, Math.min(R, (x1 - x0) / 2 + more), Math.min(R, (y1 - y0) / 2 + more)];
}
