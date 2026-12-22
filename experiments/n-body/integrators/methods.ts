// Ways of taking a step. Each is given places, speeds and a function that says
// how things are pulled where they are, and moves everything on by `h`.
//
// Written for any number of coordinates; `calls` counts how often the pull was
// asked for, since that is what costs time when there are many bodies.

export type Pull = (x: Float64Array, a: Float64Array) => void;
export interface Moving {
  x: Float64Array<ArrayBuffer>;
  v: Float64Array<ArrayBuffer>;
  t: number;
  calls: number;
}
export interface Method {
  name: string;
  /** How often it asks for the pull in one step. */
  asks: number;
  step: (m: Moving, pull: Pull, h: number) => void;
}
const room = new Map<number, Float64Array<ArrayBuffer>[]>();
/** Working space of the right length, kept from step to step. */
function space(n: number, k: number): Float64Array<ArrayBuffer>[] {
  let r = room.get(n);
  if (!r) room.set(n, (r = []));
  while (r.length < k) r.push(new Float64Array(n));
  return r;
}
/** One after the other: move by the speed, speed up by the pull; both as they were at the start. */
const euler: Method = {
  name: "Euler",
  asks: 1,
  step(m, pull, h) {
    const [a] = space(m.x.length, 1);
    pull(m.x, a!);
    m.calls++;
    for (let i = 0; i < m.x.length; i++) {
      m.x[i]! += h * m.v[i]!;
      m.v[i]! += h * a![i]!;
    }
    m.t += h;
  },
};
/** The same, but moving by the *new* speed. That is all the difference. */
const swapped: Method = {
  name: "Euler, order swapped",
  asks: 1,
  step(m, pull, h) {
    const [a] = space(m.x.length, 1);
    pull(m.x, a!);
    m.calls++;
    for (let i = 0; i < m.x.length; i++) {
      m.v[i]! += h * a![i]!;
      m.x[i]! += h * m.v[i]!;
    }
    m.t += h;
  },
};
/** Half a move, a whole push, half a move. */
function leap(m: Moving, pull: Pull, h: number): void {
  const [a] = space(m.x.length, 1);
  for (let i = 0; i < m.x.length; i++) m.x[i]! += 0.5 * h * m.v[i]!;
  pull(m.x, a!);
  m.calls++;
  for (let i = 0; i < m.x.length; i++) {
    m.v[i]! += h * a![i]!;
    m.x[i]! += 0.5 * h * m.v[i]!;
  }
  m.t += h;
}
const leapfrog: Method = { name: "Leapfrog", asks: 1, step: leap };
/** Three leaps, the middle one backwards, chosen so that their errors cancel (Yoshida, 1990). */
const FORTH = 1 / (2 - 2 ** (1 / 3));
const yoshida: Method = {
  name: "Yoshida, 4th order",
  asks: 3,
  step(m, pull, h) {
    leap(m, pull, FORTH * h);
    leap(m, pull, (1 - 2 * FORTH) * h);
    leap(m, pull, FORTH * h);
  },
};
/** Four looks ahead, averaged (Kutta, 1901). */
const kutta: Method = {
  name: "Runge-Kutta, 4th order",
  asks: 4,
  step(m, pull, h) {
    const { x, v } = m;
    const n = x.length;
    const [a1, a2, a3, a4, y, v2, v3, v4] = space(n, 8) as [Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array];
    pull(x, a1);
    for (let i = 0; i < n; i++) {
      y[i] = x[i]! + 0.5 * h * v[i]!;
      v2[i] = v[i]! + 0.5 * h * a1[i]!;
    }
    pull(y, a2);
    for (let i = 0; i < n; i++) {
      y[i] = x[i]! + 0.5 * h * v2[i]!;
      v3[i] = v[i]! + 0.5 * h * a2[i]!;
    }
    pull(y, a3);
    for (let i = 0; i < n; i++) {
      y[i] = x[i]! + h * v3[i]!;
      v4[i] = v[i]! + h * a3[i]!;
    }
    pull(y, a4);
    m.calls += 4;
    for (let i = 0; i < n; i++) {
      x[i]! += (h / 6) * (v[i]! + 2 * v2[i]! + 2 * v3[i]! + v4[i]!);
      v[i]! += (h / 6) * (a1[i]! + 2 * a2[i]! + 2 * a3[i]! + a4[i]!);
    }
    m.t += h;
  },
};
/**
 * Leapfrog with a step that is smaller where the pull is stronger. Sounds
 * sensible, and spoils it: going back would take other steps than going forth.
 */
const varied: Method = {
  name: "Leapfrog, small steps where fast",
  asks: 2,
  step(m, pull, h) {
    const [, a] = space(m.x.length, 2);
    pull(m.x, a!);
    m.calls++;
    let most = 0;
    for (let i = 0; i + 1 < m.x.length; i += 2) most = Math.max(most, Math.hypot(a![i]!, a![i + 1]!));
    leap(m, pull, h * Math.min(4, Math.max(most, 1e-6) ** -0.75));
  },
};
export const METHODS: Method[] = [euler, swapped, leapfrog, kutta, yoshida, varied];

// ---- What is moved
export interface Problem {
  /** Masses, and two coordinates for each body. */
  mass: number[];
  x: number[];
  v: number[];
  /** A natural unit of time: once round. */
  round: number;
}
/** A planet round a sun so heavy that it stays: by how far from a circle. At its furthest to begin with. */
export function ellipse(e: number): Problem {
  return { mass: [1, 0], x: [0, 0, 1 + e, 0], v: [0, 0, 0, Math.sqrt((1 - e) / (1 + e))], round: 2 * Math.PI };
}
/** Three equal bodies chasing each other along a figure of eight (Moore, 1993; Chenciner and Montgomery, 2000). */
export function eight(): Problem {
  const [x, y, u, w] = [0.97000436, -0.24308753, -0.93240737, -0.86473146];
  return { mass: [1, 1, 1], x: [x, y, -x, -y, 0, 0], v: [-u / 2, -w / 2, -u / 2, -w / 2, u, w], round: 6.32591398 };
}
/** Three bodies of 3, 4 and 5, at rest at the corners of a triangle of 3, 4 and 5 (Burrau, 1913). */
export function burrau(): Problem {
  return { mass: [3, 4, 5], x: [1, 3, -2, -1, 1, -1], v: [0, 0, 0, 0, 0, 0], round: 10 };
}
export function gravity(mass: readonly number[]): Pull {
  return (x, a) => {
    a.fill(0);
    for (let i = 0; i < mass.length; i++) for (let j = i + 1; j < mass.length; j++) {
      const dx = x[2 * j]! - x[2 * i]!;
      const dy = x[2 * j + 1]! - x[2 * i + 1]!;
      const d2 = dx * dx + dy * dy;
      const f = 1 / (d2 * Math.sqrt(d2) + 1e-300);
      a[2 * i]! += f * mass[j]! * dx;
      a[2 * i + 1]! += f * mass[j]! * dy;
      a[2 * j]! -= f * mass[i]! * dx;
      a[2 * j + 1]! -= f * mass[i]! * dy;
    }
  };
}
/** Energy; for a body without mass, per unit of mass. */
export function energy(mass: readonly number[], m: Moving): number {
  const { x, v } = m;
  let e = 0;
  const light = mass.some((q) => q === 0);
  for (let i = 0; i < mass.length; i++) {
    e += 0.5 * (light ? (mass[i] === 0 ? 1 : 0) : mass[i]!) * (v[2 * i]! ** 2 + v[2 * i + 1]! ** 2);
    for (let j = 0; j < i; j++) e -= (light ? mass[i]! + mass[j]! : mass[i]! * mass[j]!) / Math.hypot(x[2 * i]! - x[2 * j]!, x[2 * i + 1]! - x[2 * j + 1]!);
  }
  return e;
}
/** Where a planet on the ellipse truly is at a time (Kepler's equation, solved by Newton). */
export function truth(e: number, t: number): [number, number] {
  // It began at its furthest: half a round after its nearest.
  const M = t + Math.PI;
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 30; i++) {
    const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= d;
    if (Math.abs(d) < 1e-14) break;
  }
  return [-(Math.cos(E) - e), -Math.sqrt(1 - e * e) * Math.sin(E)];
}
