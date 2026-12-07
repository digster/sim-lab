// The courses the handling sketches drive: a skidpad (a 40 m circle), the
// ISO 3888-1 double lane change, an open plain with a straight road for the
// open-loop tests (step steer, sine with dwell), and a small circuit. A
// course is a path for the scripted driver to follow, plus what to paint:
// road surfaces, lines and cones.

import { G } from "./car.ts";
import type { Pose } from "./vehicle.ts";

export type Point = [number, number];

/** A polyline the driver can follow, with distances along it. */
export class Path {
  readonly points: Point[];
  readonly closed: boolean;
  /** Distance along the path at each point (m). */
  readonly s: number[];
  readonly length: number;

  constructor(points: Point[], closed: boolean) {
    this.points = points;
    this.closed = closed;
    this.s = [0];
    const n = points.length;
    for (let i = 1; i < n + (closed ? 1 : 0); i++) {
      const [ax, ay] = points[i - 1]!;
      const [bx, by] = points[i % n]!;
      this.s.push(this.s[i - 1]! + Math.hypot(bx - ax, by - ay));
    }
    this.length = this.s[this.s.length - 1]!;
  }

  /** The point at distance s along the path (wrapping if closed, clamped if open). */
  at(s: number): Point {
    const n = this.points.length;
    let d = this.closed ? ((s % this.length) + this.length) % this.length : Math.min(Math.max(s, 0), this.length);
    let lo = 0;
    let hi = this.s.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.s[mid]! <= d) lo = mid;
      else hi = mid;
    }
    const seg = this.s[hi]! - this.s[lo]!;
    d = seg > 0 ? (d - this.s[lo]!) / seg : 0;
    const [ax, ay] = this.points[lo % n]!;
    const [bx, by] = this.points[hi % n]!;
    return [ax + (bx - ax) * d, ay + (by - ay) * d];
  }

  /**
   * The distance along the path of the point nearest (x, y), searching
   * near `hint` (the last answer) so the driver never jumps to another
   * part of the course; pass NaN to search everywhere.
   */
  nearest(x: number, y: number, hint = Number.NaN): number {
    const n = this.points.length;
    const segments = this.closed ? n : n - 1;
    let best = Number.POSITIVE_INFINITY;
    let bestS = 0;
    for (let i = 0; i < segments; i++) {
      const s0 = this.s[i]!;
      if (!Number.isNaN(hint)) {
        let gap = Math.abs(s0 - hint);
        if (this.closed) gap = Math.min(gap, this.length - gap);
        if (gap > 40) continue;
      }
      const [ax, ay] = this.points[i]!;
      const [bx, by] = this.points[(i + 1) % n]!;
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
      const d = Math.hypot(ax + dx * t - x, ay + dy * t - y);
      if (d < best) {
        best = d;
        bestS = s0 + t * Math.sqrt(len2);
      }
    }
    return bestS;
  }

  /** Signed curvature (1/m, + turning left) at distance s, from three points 2 m apart. */
  curvature(s: number): number {
    const [ax, ay] = this.at(s - 2);
    const [bx, by] = this.at(s);
    const [cx, cy] = this.at(s + 2);
    const cross = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
    const d = Math.hypot(bx - ax, by - ay) * Math.hypot(cx - bx, cy - by) * Math.hypot(cx - ax, cy - ay);
    return d > 1e-9 ? (2 * cross) / d : 0;
  }
}

/** What a course paints on the ground. */
export interface Paint {
  /** Road surfaces: polylines with a width (m). */
  roads: { points: Point[]; width: number; closed: boolean }[];
  /** Painted lines (m wide 0.15), dashed or solid. */
  lines: { points: Point[]; closed: boolean; dashed: boolean }[];
  /** Cones. */
  cones: Point[];
}

export interface Course {
  name: string;
  start: Pose;
  /** How many metres the view spans across. */
  view: number;
  /** The middle of where the car goes: tyre marks are kept within 140 m of it. */
  centre: Point;
  path: Path;
  paint: Paint;
  /** The driver's target speed (m/s) at distance s along the path and time t. */
  speed(s: number, t: number): number;
}

const circle = (cx: number, cy: number, r: number, n = 180): Point[] =>
  Array.from({ length: n }, (_, i): Point => [cx + r * Math.sin((2 * Math.PI * i) / n), cy - r * Math.cos((2 * Math.PI * i) / n)]);

/** A 40 m skidpad, driven anticlockwise from its southern point, the speed rising until the car runs wide. */
export function skidpad(start: number, rise: number): Course {
  const r = 40;
  const ring = circle(0, r, r);
  return {
    name: "Skidpad",
    start: { x: 0, y: 0, heading: 0, speed: start },
    view: 90,
    centre: [0, r],
    path: new Path(ring, true),
    paint: {
      roads: [{ points: ring, width: 10, closed: true }],
      lines: [{ points: ring, closed: true, dashed: true }],
      cones: circle(0, r, r + 6, 36).concat(circle(0, r, r - 6, 24)),
    },
    speed: (_s, t) => start + rise * t,
  };
}

/** A straight road along the x axis, for the open-loop tests. */
export function straight(speed: number, name: string): Course {
  const line: Point[] = [
    [-200, 0],
    [2000, 0],
  ];
  return {
    name,
    start: { x: 0, y: 0, heading: 0, speed },
    view: 80,
    centre: [100, 0],
    path: new Path(line, false),
    paint: {
      roads: [{ points: line, width: 7.5, closed: false }],
      lines: [
        { points: line.map(([x]): Point => [x, 3.6]), closed: false, dashed: false },
        { points: line.map(([x]): Point => [x, -3.6]), closed: false, dashed: false },
      ],
      cones: [],
    },
    speed: () => speed,
  };
}

/**
 * ISO 3888-1's double lane change: 15 m in the lane, across 3.5 m over
 * 30 m, 25 m in the other lane, back over 25 m, 15 m out. Lane widths
 * from the standard for a 1.8 m wide car.
 */
export function laneChange(speed: number): Course {
  const smooth = (t: number): number => t * t * (3 - 2 * t);
  const centre: Point[] = [];
  for (let x = -60; x <= 260; x += 1) {
    let y = 0;
    if (x > 15 && x < 45) y = 3.5 * smooth((x - 15) / 30);
    else if (x >= 45 && x <= 70) y = 3.5;
    else if (x > 70 && x < 95) y = 3.5 * (1 - smooth((x - 70) / 25));
    centre.push([x, y]);
  }
  const cones: Point[] = [];
  const gate = (x0: number, x1: number, y: number, width: number): void => {
    for (let x = x0; x <= x1; x += 5) cones.push([x, y + width / 2], [x, y - width / 2]);
  };
  gate(0, 15, 0, 1.1 * 1.8 + 0.25);
  gate(45, 70, 3.5, 1.8 + 1);
  gate(95, 110, 0, 1.3 * 1.8 + 0.25);
  return {
    name: "Lane change",
    start: { x: -50, y: 0, heading: 0, speed },
    view: 60,
    centre: [50, 0],
    path: new Path(centre, false),
    paint: {
      roads: [{ points: centre, width: 9, closed: false }],
      lines: [],
      cones,
    },
    speed: () => speed,
  };
}

/** Catmull-Rom through control points, closed, about one point a metre. */
function spline(control: Point[]): Point[] {
  const out: Point[] = [];
  const n = control.length;
  for (let i = 0; i < n; i++) {
    const p0 = control[(i - 1 + n) % n]!;
    const p1 = control[i]!;
    const p2 = control[(i + 1) % n]!;
    const p3 = control[(i + 2) % n]!;
    const steps = Math.max(2, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1])));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number): number =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return out;
}

/**
 * Target speeds round a closed path for a car that corners at `lateral`
 * (m/s²), brakes at `braking` and accelerates at `accel`: the corner
 * limits, then a forward pass for acceleration and a backward one for
 * braking. Grip used for cornering is not there for braking or
 * accelerating (a friction ellipse), so braking ends before the corner
 * does. The same solver as Racing Line's.
 */
export function speedProfile(path: Path, lateral: number, braking: number, accel: number, top: number): number[] {
  const n = Math.ceil(path.length);
  const v = new Array<number>(n);
  const kappa = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    kappa[i] = Math.abs(path.curvature(i));
    v[i] = Math.min(top, Math.sqrt(lateral / Math.max(kappa[i]!, 1e-6)));
  }
  /** What is left of a longitudinal limit at speed u on a bend of curvature k. */
  const left = (limit: number, u: number, k: number): number => limit * Math.sqrt(Math.max(0, 1 - ((u * u * k) / lateral) ** 2));
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      const j = (i - 1 + n) % n;
      const prev = v[j]!;
      v[i] = Math.min(v[i]!, Math.sqrt(prev * prev + 2 * left(accel, prev, kappa[j]!)));
    }
    for (let i = n - 1; i >= 0; i--) {
      const j = (i + 1) % n;
      const next = v[j]!;
      v[i] = Math.min(v[i]!, Math.sqrt(next * next + 2 * left(braking, next, kappa[j]!)));
    }
  }
  return v;
}

/** A small circuit: a hairpin, a fast sweeper and an S-bend, about 700 m. */
export function circuit(mu: number): Course {
  const control: Point[] = [
    [0, 0],
    [80, 0],
    [130, 10],
    [150, 50],
    [120, 85],
    [80, 75],
    [55, 95],
    [70, 130],
    [30, 150],
    [-30, 130],
    [-60, 90],
    [-55, 40],
    [-40, 10],
  ];
  const line = spline(control);
  const path = new Path(line, true);
  const profile = speedProfile(path, 0.8 * mu * G, 0.6 * mu * G, Math.min(0.3, 0.6 * mu) * G, 40);
  return {
    name: "Circuit",
    start: { x: 0, y: 0, heading: 0, speed: 12 },
    view: 100,
    centre: [45, 75],
    path,
    paint: {
      roads: [{ points: line, width: 10, closed: true }],
      lines: [{ points: line, closed: true, dashed: true }],
      cones: [],
    },
    speed: (s) => profile[Math.floor(((s % path.length) + path.length) % path.length) % profile.length]!,
  };
}
