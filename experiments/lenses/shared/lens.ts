// Camera lenses as opticians write them down: one line per surface, front to
// back, in millimetres. A surface has a radius of curvature (positive when
// its centre lies behind it, 0 for flat), the distance to the next surface,
// the glass that follows it (index for yellow light and Abbe number, how
// little it spreads colours), and its clear diameter. The iris is a flat
// surface with no glass.
//
// Rays are traced exactly: meet the sphere, bend by Snell's law, go on to
// the next. The paraxial trace (small angles, sin θ = θ) gives what an
// ideal lens of the same power would do: focal length, focus and pupils.

export interface Surface {
  r: number;
  t: number;
  n: number;
  /** Abbe number (0 for air). */
  V: number;
  d: number;
  stop?: boolean;
}
const s = (r: number, t: number, n: number, V: number, d: number): Surface => ({ r, t, n, V, d });
const iris = (t: number, d: number): Surface => ({ r: 0, t, n: 1, V: 0, d, stop: true });

/**
 * Real designs. The triplet is the well-known 50 mm f/5 worked example
 * (H. Dennis Taylor's 1893 idea); the double Gauss is Tronnier's (US patent
 * 2,673,491) and the wide angle and fisheye are from Warren Smith's *Modern
 * Lens Design*, all three as scaled by Kolb, Mitchell and Hanrahan and by
 * the pbrt renderer. Abbe numbers of the last two are those of ordinary
 * glasses of the same index.
 */
export const LENSES: Record<string, Surface[]> = {
  "Single lens": [s(51.5, 5, 1.517, 64.2, 22), s(-51.5, 3, 1, 0, 22), iris(0, 20)],
  Achromat: [s(31.4, 6, 1.517, 64.2, 22), s(-22.85, 2, 1.673, 32.2, 22), s(-64.1, 3, 1, 0, 22), iris(0, 20)],
  Triplet: [s(22.014, 3.259, 1.6204, 60.3, 19), s(-435.76, 6.008, 1, 0, 19), s(-22.213, 1, 1.62, 36.4, 10.2), s(20.292, 2.4, 1, 0, 10.2), iris(2.35, 9), s(79.684, 2.952, 1.6204, 60.3, 15), s(-18.395, 0, 1, 0, 15)],
  "Double Gauss": [
    s(29.475, 3.76, 1.67, 47.1, 25.2), s(84.83, 0.12, 1, 0, 25.2), s(19.275, 4.025, 1.67, 47.1, 23), s(40.77, 3.275, 1.699, 30.1, 23), s(12.75, 5.705, 1, 0, 18), iris(4.5, 17.1),
    s(-14.495, 1.18, 1.603, 38, 17), s(40.77, 6.065, 1.658, 57.3, 20), s(-20.385, 0.19, 1, 0, 20), s(437.065, 3.22, 1.717, 48, 20), s(-39.73, 0, 1, 0, 20),
  ],
  "Wide angle": [
    s(35.98738, 1.21638, 1.54, 59.7, 23.716), s(11.69718, 9.9957, 1, 0, 17.996), s(13.08714, 5.12622, 1.772, 49.6, 12.364), s(-22.63294, 1.76924, 1.617, 36.6, 9.812), s(71.05802, 0.8184, 1, 0, 9.152), iris(2.27766, 8.756),
    s(-9.58584, 2.43254, 1.617, 36.6, 8.184), s(-11.28864, 0.11506, 1, 0, 9.152), s(-166.7765, 3.09606, 1.713, 53.9, 10.648), s(-7.5911, 1.32682, 1.805, 25.4, 11.44), s(-16.7662, 3.98068, 1, 0, 12.276), s(-7.70286, 1.21638, 1.617, 36.6, 13.42), s(-11.97328, 0, 1, 0, 17.996),
  ],
  Fisheye: [
    s(30.2249, 0.8335, 1.62, 60.3, 30.34), s(11.3931, 7.4136, 1, 0, 20.68), s(75.2019, 1.0654, 1.639, 55.4, 17.8), s(8.3349, 11.1549, 1, 0, 13.42), s(9.5882, 2.0054, 1.654, 39.6, 9.02), s(43.8677, 5.3895, 1, 0, 8.14), iris(1.4163, 6.08),
    s(29.4541, 2.1934, 1.517, 64.2, 5.96), s(-5.2265, 0.9714, 1.805, 25.4, 5.84), s(-14.2884, 0.0627, 1, 0, 5.96), s(-22.3726, 0.94, 1.673, 32.2, 5.96), s(-15.0404, 0, 1, 0, 6.52),
  ],
};

/** Wavelengths (µm): the red, yellow and blue lines glasses are specified at (C, d, F). */
export const LINES = { C: 0.6563, d: 0.5876, F: 0.4861 };

/** A glass's index at a wavelength (µm), from its index at d and its Abbe number (Cauchy's law, two terms). */
export function index(n: number, V: number, wave: number): number {
  if (V === 0 || n === 1) return n;
  const B = (n - 1) / V / (1 / LINES.F ** 2 - 1 / LINES.C ** 2);
  return n + B * (1 / wave ** 2 - 1 / LINES.d ** 2);
}

/** Where each surface's vertex is, from the first at 0; the last entry is the last surface's. */
export function vertices(lens: Surface[]): number[] {
  const z = [0];
  for (let i = 1; i < lens.length; i++) z.push(z[i - 1]! + lens[i - 1]!.t);
  return z;
}

/** How far a face of radius r curves back from its middle at height h. */
export function sag(r: number, h: number): number {
  if (r === 0) return 0;
  const k = Math.min(Math.abs(h), Math.abs(r) * 0.999);
  return r - Math.sign(r) * Math.sqrt(r * r - k * k);
}

export type P3 = [number, number, number];
export interface Path {
  /** Points where the ray met each surface (fewer than all if it was stopped). */
  points: P3[];
  dir: P3;
  /** Whether it got through every surface and the iris. */
  through: boolean;
}

/** Traces a ray from in front of the lens. `iris` is the iris's radius. */
export function trace(lens: Surface[], from: P3, dir: P3, wave: number, irisRadius: number): Path {
  let [ox, oy, oz] = from;
  let [dx, dy, dz] = dir;
  const points: P3[] = [];
  let z = 0;
  let n1 = 1;
  for (const f of lens) {
    let t: number;
    let nx = 0;
    let ny = 0;
    let nz = -1;
    if (f.r === 0) t = (z - oz) / dz;
    else {
      // The sphere, on the side of its vertex.
      const cz = z + f.r - oz;
      const b = -ox * dx - oy * dy + cz * dz;
      const c = ox * ox + oy * oy + cz * cz - f.r * f.r;
      const disc = b * b - c;
      if (disc < 0) return { points, dir: [dx, dy, dz], through: false };
      const q = Math.sqrt(disc);
      t = dz > 0 === f.r > 0 ? b - q : b + q;
      nx = (ox + dx * t) / f.r;
      ny = (oy + dy * t) / f.r;
      nz = (oz + dz * t - z - f.r) / f.r;
    }
    ox += dx * t;
    oy += dy * t;
    oz += dz * t;
    points.push([ox, oy, oz]);
    const edge = f.stop ? irisRadius : f.d / 2;
    if (ox * ox + oy * oy > edge * edge) return { points, dir: [dx, dy, dz], through: false };
    const n2 = index(f.n, f.V, wave);
    if (n2 !== n1) {
      let cos = -(dx * nx + dy * ny + dz * nz);
      if (cos < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
        cos = -cos;
      }
      const e = n1 / n2;
      const k = 1 - e * e * (1 - cos * cos);
      if (k < 0) return { points, dir: [dx, dy, dz], through: false };
      const m = e * cos - Math.sqrt(k);
      dx = e * dx + m * nx;
      dy = e * dy + m * ny;
      dz = e * dz + m * nz;
    }
    n1 = n2;
    z += f.t;
  }
  return { points, dir: [dx, dy, dz], through: true };
}

/** Where a traced ray meets the plane `film` behind the last surface. */
export function land(lens: Surface[], p: Path, film: number): [number, number] {
  const last = p.points[p.points.length - 1]!;
  const t = (vertices(lens)[lens.length - 1]! + film - last[2]) / p.dir[2];
  return [last[0] + p.dir[0] * t, last[1] + p.dir[1] * t];
}

/** Paraxial: a ray at height y and slope u (dy/dz) before surface `first`, followed to just after surface `last`. */
function gentle(lens: Surface[], y: number, u: number, first: number, last: number, wave: number, n0 = 1): { y: number; u: number } {
  let n1 = n0;
  for (let i = first; i <= last; i++) {
    const f = lens[i]!;
    const n2 = index(f.n, f.V, wave);
    const c = f.r === 0 ? 0 : 1 / f.r;
    u = (n1 * u - y * c * (n2 - n1)) / n2;
    if (i < last) y += u * f.t;
    n1 = n2;
  }
  return { y, u };
}

export interface Ideal {
  /** Focal length (mm); negative for a lens that spreads light. */
  focal: number;
  /** From the last surface back to where light from the focus distance meets. */
  film: number;
  /** The same for light from infinitely far. */
  back: number;
  /** The iris as seen from the front: where it appears (from the first surface) and how large per mm of iris. */
  entrance: number;
  scale: number;
}

/** What small angles say about a lens focused at `distance` mm in front of it (Infinity for the horizon). */
export function ideal(lens: Surface[], distance = Infinity, wave = LINES.d): Ideal {
  const last = lens.length - 1;
  const far = gentle(lens, 1, 0, 0, last, wave);
  const near = Number.isFinite(distance) ? gentle(lens, distance * 1e-3, 1e-3, 0, last, wave) : far;
  // The iris seen from the front: a ray from its centre, run backwards through the surfaces before it.
  const at = lens.findIndex((f) => f.stop);
  let entrance = 0;
  let scale = 1;
  if (at > 0) {
    const run = (y: number, u: number): { y: number; u: number } => {
      for (let i = at - 1; i >= 0; i--) {
        const f = lens[i]!;
        const n1 = i === 0 ? 1 : index(lens[i - 1]!.n, lens[i - 1]!.V, wave);
        const n2 = index(f.n, f.V, wave);
        y -= u * f.t;
        u = (n2 * u + y * (f.r === 0 ? 0 : 1 / f.r) * (n2 - n1)) / n1;
      }
      return { y, u };
    };
    const centre = run(0, 1e-3);
    entrance = -centre.y / centre.u;
    // A ray through the iris's edge that leaves the front level shows how tall the edge looks.
    const rim = run(1, 0);
    scale = rim.y + rim.u * entrance;
  }
  return { focal: -1 / far.u, film: -near.y / near.u, back: -far.y / far.u, entrance, scale };
}

/** The iris radius that gives an f-number: the iris must look focal / N across from the front. */
export function irisFor(lens: Surface[], fNumber: number): number {
  const p = ideal(lens);
  const widest = (lens.find((f) => f.stop)?.d ?? 20) / 2;
  return Math.min(widest, Math.abs(p.focal / (2 * fNumber * p.scale)));
}

/** A bundle of parallel light from `degrees` off the axis: rays evenly over the entrance pupil, in rings. */
export function bundle(lens: Surface[], degrees: number, wave: number, iris: number, rings: number): Path[] {
  const p = ideal(lens);
  const a = (degrees * Math.PI) / 180;
  const dir: P3 = [0, Math.sin(a), Math.cos(a)];
  // Start well in front, aimed at points of the pupil, a little oversized: the real pupil shifts off axis.
  const start = -60;
  const out: Path[] = [];
  const R = Math.abs(iris * p.scale) * 1.25;
  for (let k = 0; k <= rings; k++) {
    const count = k === 0 ? 1 : 6 * k;
    for (let i = 0; i < count; i++) {
      const q = (2 * Math.PI * i) / count;
      const x = ((R * k) / rings) * Math.cos(q);
      const y = ((R * k) / rings) * Math.sin(q);
      const run = p.entrance - start;
      out.push(trace(lens, [x, y - (dir[1] / dir[2]) * run, start], dir, wave, iris));
    }
  }
  return out.filter((r) => r.through);
}

/** The film distance where light from straight ahead makes its smallest spot, near the paraxial one (golden-section search). */
export function sharpest(lens: Surface[], iris: number, wave = LINES.d): number {
  const guess = ideal(lens).back;
  const rays = bundle(lens, 0, wave, iris, 6);
  if (rays.length < 3) return guess;
  const spread = (film: number): number => rays.reduce((a, r) => a + land(lens, r, film).reduce((q, v) => q + v * v, 0), 0);
  const reach = Math.max(2, Math.abs(guess) * 0.15);
  let a = guess - reach;
  let b = guess + reach;
  const g = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 40; i++) {
    const c = b - g * (b - a);
    const d = a + g * (b - a);
    if (spread(c) < spread(d)) b = d;
    else a = c;
  }
  return (a + b) / 2;
}
