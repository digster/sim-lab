// The circuits the Racing Line algorithms drive: a closed centre line
// through control points (a Catmull-Rom spline), sampled at stations about
// 3 m apart, each with the normal across the track, and the track's width.
// Every line is a set of offsets α along those normals, kept a car's
// half-width inside the edges, so a line is any point of a box: easy to
// optimise over, and to keep on the track.

export type Point = [number, number];

export interface Track {
  name: string;
  /** Control points (m) and the track's width (m). */
  control: Point[];
  width: number;
}

/** How far inside each edge a line's centre must stay (m): half a car's width and a little. */
export const MARGIN = 1.2;

export const TRACKS: Record<string, Point[]> = {
  "Hairpin and esses": [
    [0, 0],
    [180, 0],
    [240, 25],
    [250, 80],
    [215, 110],
    [170, 95],
    [130, 125],
    [140, 175],
    [95, 200],
    [20, 185],
    [-40, 150],
    [-60, 90],
    [-45, 30],
  ],
  Oval: [
    [0, 0],
    [200, 0],
    [260, 60],
    [200, 120],
    [0, 120],
    [-60, 60],
  ],
  Chicanes: [
    [0, 0],
    [120, 0],
    [150, 25],
    [190, 0],
    [300, 0],
    [330, 70],
    [280, 130],
    [160, 120],
    [130, 150],
    [90, 120],
    [-20, 130],
    [-60, 60],
  ],
};

/** A circle of radius r as control points (for the textbook lap). */
export function circle(r: number): Point[] {
  return Array.from({ length: 24 }, (_, i): Point => [r * Math.cos((2 * Math.PI * i) / 24), r * Math.sin((2 * Math.PI * i) / 24)]);
}

/** The track's stations: centre points, unit normals (to the left), and how many. */
export interface Stations {
  centre: Point[];
  normal: Point[];
  count: number;
  /** The half-width a line's offset may use (m). */
  room: number;
}

/** Samples a closed Catmull-Rom spline through the control points at about `spacing` m. */
export function stations(control: Point[], width: number, spacing = 3): Stations {
  const fine: Point[] = [];
  const n = control.length;
  for (let i = 0; i < n; i++) {
    const p0 = control[(i - 1 + n) % n]!;
    const p1 = control[i]!;
    const p2 = control[(i + 1) % n]!;
    const p3 = control[(i + 2) % n]!;
    for (let k = 0; k < 40; k++) {
      const t = k / 40;
      const f = (a: number, b: number, c: number, d: number): number =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
      fine.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  // Resample evenly by arc length.
  const s = [0];
  for (let i = 1; i <= fine.length; i++) {
    const a = fine[i - 1]!;
    const b = fine[i % fine.length]!;
    s.push(s[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = s[s.length - 1]!;
  const count = Math.max(24, Math.round(total / spacing));
  const centre: Point[] = [];
  let j = 0;
  for (let k = 0; k < count; k++) {
    const target = (k * total) / count;
    while (s[j + 1]! < target) j++;
    const a = fine[j]!;
    const b = fine[(j + 1) % fine.length]!;
    const t = (target - s[j]!) / (s[j + 1]! - s[j]!);
    centre.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  const normal = centre.map((_, i): Point => {
    const a = centre[(i - 1 + count) % count]!;
    const b = centre[(i + 1) % count]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l];
  });
  return { centre, normal, count, room: width / 2 - MARGIN };
}

/** A line's points from its offsets. */
export function linePoints(st: Stations, alpha: number[]): Point[] {
  return st.centre.map((c, i) => [c[0] + st.normal[i]![0] * alpha[i]!, c[1] + st.normal[i]![1] * alpha[i]!]);
}

/** A closed line's length (m). */
export function lineLength(points: Point[]): number {
  let l = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    l += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return l;
}

/** Signed curvature (1/m) at each point of a closed line, from it and its neighbours (the circle through three points). */
export function curvatures(points: Point[]): number[] {
  const n = points.length;
  return points.map((b, i) => {
    const a = points[(i - 1 + n) % n]!;
    const c = points[(i + 1) % n]!;
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[0] - b[0], c[1] - b[1]) * Math.hypot(c[0] - a[0], c[1] - a[1]);
    return d > 1e-12 ? (2 * cross) / d : 0;
  });
}
