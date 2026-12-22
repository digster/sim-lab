// A robot arm in space: a chain of links, each turned about its own axis
// from the one before. Where the hand is and which way it points comes from
// multiplying the turns out. The other way is damped least squares, now on
// six numbers: three of place and three of direction.

export type V3 = [number, number, number];
/** A turn, as three columns: where x, y and z go. */
export type Turn = [V3, V3, V3];

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const apply = (t: Turn, v: V3): V3 => [t[0][0] * v[0] + t[1][0] * v[1] + t[2][0] * v[2], t[0][1] * v[0] + t[1][1] * v[1] + t[2][1] * v[2], t[0][2] * v[0] + t[1][2] * v[1] + t[2][2] * v[2]];
export const compose = (a: Turn, b: Turn): Turn => [apply(a, b[0]), apply(a, b[1]), apply(a, b[2])];
/** Turning by an angle about a unit axis (Rodrigues). */
export function about(axis: V3, angle: number): Turn {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const spin = (v: V3): V3 => {
    const k = dot(axis, v) * (1 - c);
    const w = cross(axis, v);
    return [v[0] * c + w[0] * s + axis[0] * k, v[1] * c + w[1] * s + axis[1] * k, v[2] * c + w[2] * s + axis[2] * k];
  };
  return [spin([1, 0, 0]), spin([0, 1, 0]), spin([0, 0, 1])];
}
/** The turn that takes `a` to `b`, as an axis times an angle. */
export function between(a: Turn, b: Turn): V3 {
  // R = b aᵀ; its odd part is the axis times the sine, its trace gives the cosine.
  let trace = 0;
  let w: V3 = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    trace += dot(a[k]!, b[k]!);
    w = add(w, cross(a[k]!, b[k]!));
  }
  const sine = Math.hypot(...w) / 2;
  const angle = Math.atan2(sine, (trace - 1) / 2);
  if (sine < 1e-9) return angle < 1 ? [w[0] / 2, w[1] / 2, w[2] / 2] : [Math.PI, 0, 0];
  const k = angle / (2 * sine);
  return [w[0] * k, w[1] * k, w[2] * k];
}

export interface Joint {
  /** From the joint before to this one, in that one's frame at rest (m). */
  from: V3;
  axis: V3;
  low: number;
  high: number;
}
const D = Math.PI / 180;
/** Like a mid-sized factory arm: it reaches 1.25 m from its shoulder. All axes and offsets with the arm straight up. */
export const JOINTS: Joint[] = [
  { from: [0, 0.18, 0], axis: [0, 1, 0], low: -300 * D, high: 300 * D },
  { from: [0.09, 0.22, 0], axis: [0, 0, 1], low: -140 * D, high: 100 * D },
  { from: [0, 0.56, 0], axis: [0, 0, 1], low: -160 * D, high: 160 * D },
  { from: [0.04, 0.25, 0], axis: [0, 1, 0], low: -300 * D, high: 300 * D },
  { from: [0, 0.29, 0], axis: [0, 0, 1], low: -130 * D, high: 130 * D },
  { from: [0, 0.09, 0], axis: [0, 1, 0], low: -360 * D, high: 360 * D },
];
/** A seventh, half-way up the upper arm, that lets the elbow swing round while the hand stays put. */
const EXTRA: Joint = { from: [0, 0.26, 0], axis: [0, 1, 0], low: -170 * D, high: 170 * D };
/** From the last joint to between the fingers. */
export const TOOL: V3 = [0, 0.17, 0];
export const COMFORT = [0, -0.35, -1.5, 0, -1.3, 0];

export interface Goal {
  at: V3;
  turn: Turn;
}
export class Robot {
  readonly joints: Joint[];
  angle: Float64Array;
  comfort: Float64Array;
  /** Joints' places, their axes, and the hand. */
  at: V3[] = [];
  axes: V3[] = [];
  hand: V3 = [0, 0, 0];
  turn: Turn = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  /** Frames after each joint, to draw by. */
  frames: Turn[] = [];

  constructor(seven = false) {
    this.joints = seven ? [JOINTS[0]!, JOINTS[1]!, EXTRA, { ...JOINTS[2]!, from: [0, 0.3, 0] }, ...JOINTS.slice(3)] : JOINTS;
    this.comfort = Float64Array.from(seven ? [0, -0.35, 0, -1.5, 0, -1.3, 0] : COMFORT);
    this.angle = this.comfort.slice();
    this.place();
  }
  get n(): number {
    return this.joints.length;
  }
  place(): void {
    let t: Turn = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    let p: V3 = [0, 0, 0];
    this.at = [];
    this.axes = [];
    this.frames = [];
    this.joints.forEach((j, i) => {
      p = add(p, apply(t, j.from));
      this.at.push(p);
      this.axes.push(apply(t, j.axis));
      t = compose(t, about(j.axis, this.angle[i]!));
      this.frames.push(t);
    });
    this.hand = add(p, apply(t, TOOL));
    this.turn = t;
  }
  /** Six numbers for each joint: how the hand moves (m) and turns (radians, times `lever`) for a small turn of it. */
  columns(lever: number): Float64Array[] {
    return this.at.map((p, i) => {
      const w = this.axes[i]!;
      const v = cross(w, [this.hand[0] - p[0], this.hand[1] - p[1], this.hand[2] - p[2]]);
      return Float64Array.of(v[0], v[1], v[2], w[0] * lever, w[1] * lever, w[2] * lever);
    });
  }
  /** How far off: metres, and radians. */
  off(goal: Goal): [number, number] {
    return [Math.hypot(goal.at[0] - this.hand[0], goal.at[1] - this.hand[1], goal.at[2] - this.hand[2]), Math.hypot(...between(this.turn, goal.turn))];
  }
  /** One iteration towards a goal. With a seventh joint, what is left over drifts back to the comfortable pose. */
  reach(goal: Goal, damping: number, ease = 0.05): void {
    const lever = 0.3; // a radian of the wrist counts as 30 cm
    const J = this.columns(lever);
    const w = between(this.turn, goal.turn);
    const e = Float64Array.of(goal.at[0] - this.hand[0], goal.at[1] - this.hand[1], goal.at[2] - this.hand[2], w[0] * lever, w[1] * lever, w[2] * lever);
    // Not too far at once.
    const size = Math.hypot(...e);
    if (size > 0.25) for (let k = 0; k < 6; k++) e[k]! *= 0.25 / size;
    const wish = Float64Array.from(this.angle, (v, i) => (i === 0 || i === this.n - 1 ? 0 : ease * (this.comfort[i]! - v)));
    // What the wish would do to the hand is taken off again: it may only use what the hand can spare.
    if (this.n > 6) for (let k = 0; k < 6; k++) for (let i = 0; i < this.n; i++) e[k]! -= J[i]![k]! * wish[i]!;
    const f = solve6(J, e, damping);
    for (let i = 0; i < this.n; i++) {
      let d = this.n > 6 ? wish[i]! : 0;
      for (let k = 0; k < 6; k++) d += J[i]![k]! * f[k]!;
      const j = this.joints[i]!;
      this.angle[i] = Math.min(j.high, Math.max(j.low, this.angle[i]! + Math.min(0.4, Math.max(-0.4, d))));
    }
    this.place();
  }
  /** Yoshikawa's measure of how freely the hand can move and turn: nothing at a singularity. */
  freedom(): number {
    const A = gram(this.columns(0.3), 0);
    // det by elimination
    let det = 1;
    for (let i = 0; i < 6; i++) {
      det *= A[i]![i]!;
      if (A[i]![i]! < 1e-14) return 0;
      for (let k = i + 1; k < 6; k++) {
        const m = A[k]![i]! / A[i]![i]!;
        for (let j = i; j < 6; j++) A[k]![j]! -= m * A[i]![j]!;
      }
    }
    return Math.sqrt(Math.max(0, det));
  }
}
function gram(J: Float64Array[], damping: number): Float64Array[] {
  return Array.from({ length: 6 }, (_, a) => Float64Array.from({ length: 6 }, (_, b) => J.reduce((s, c) => s + c[a]! * c[b]!, a === b ? damping * damping : 0)));
}
/** (J Jᵀ + λ²)⁻¹ e. */
function solve6(J: Float64Array[], e: Float64Array, damping: number): Float64Array {
  const A = gram(J, Math.max(damping, 1e-6));
  const f = e.slice();
  for (let i = 0; i < 6; i++) {
    for (let k = i + 1; k < 6; k++) {
      const m = A[k]![i]! / A[i]![i]!;
      for (let j = i; j < 6; j++) A[k]![j]! -= m * A[i]![j]!;
      f[k]! -= m * f[i]!;
    }
  }
  for (let i = 5; i >= 0; i--) {
    for (let j = i + 1; j < 6; j++) f[i]! -= A[i]![j]! * f[j]!;
    f[i]! /= A[i]![i]!;
  }
  return f;
}
