// Someone to wear it: a figure of fourteen capsules, moved by a few angles. No
// muscles and no balance: it is a puppet, and the cloth has no say.

import { type Capsule, capsule } from "../shared/fabric.ts";

type V = [number, number, number];
export type Moves = "Stands" | "Walks" | "Twirls" | "Dances";
/** Angles in radians. Arms: raised sideways, swung forwards, bent. Legs: swung forwards, knee bent. */
export interface Pose {
  turn: number;
  sway: number;
  bob: number;
  lean: number;
  twist: number;
  armOut: [number, number];
  armForth: [number, number];
  elbow: [number, number];
  leg: [number, number];
  legOut: [number, number];
  knee: [number, number];
}
/** Arms straight out: the way a pattern is easiest sewn round one. */
export const spread = (): Pose => ({ turn: 0, sway: 0, bob: 0, lean: 0, twist: 0, armOut: [1.57, 1.57], armForth: [0, 0], elbow: [0, 0], leg: [0, 0], legOut: [0.06, 0.06], knee: [0.02, 0.02] });
export function poseOf(moves: Moves, t: number): Pose {
  const p = spread();
  p.armOut = [0.32, 0.32];
  p.elbow = [0.25, 0.25];
  if (moves === "Stands") {
    p.sway = 0.02 * Math.sin(1.1 * t);
    p.turn = 0.25 * Math.sin(0.4 * t);
  } else if (moves === "Walks") {
    const w = 5.2 * t;
    const s = Math.sin(w);
    p.leg = [0.48 * s, -0.48 * s];
    p.knee = [0.12 + 0.62 * Math.max(0, Math.cos(w)), 0.12 + 0.62 * Math.max(0, -Math.cos(w))];
    p.armForth = [-0.5 * s, 0.5 * s];
    p.sway = 0.025 * Math.cos(w);
    p.bob = 0.018 * Math.cos(2 * w);
    p.twist = 0.12 * s;
    p.turn = 0.7 * Math.sin(0.25 * t);
  } else if (moves === "Twirls") {
    // Turns three times, faster and slower again, stands, and turns the other way.
    const k = (t % 9) / 9;
    const go = Math.sin(Math.PI * Math.min(1, k / 0.75)) ** 2;
    p.turn = (Math.floor(t / 9) % 2 ? -1 : 1) * 6 * Math.PI * spin(Math.min(1, k / 0.75));
    p.armOut = [0.32 + 0.85 * go, 0.32 + 0.85 * go];
    p.leg = [0.12 * go, -0.08 * go];
    p.sway = 0.02 * Math.sin(3 * t);
  } else {
    const b = 6 * t;
    p.sway = 0.075 * Math.sin(b * 0.5);
    p.bob = -0.035 + 0.03 * Math.cos(b);
    p.lean = 0.08 * Math.sin(b * 0.25);
    p.twist = 0.35 * Math.sin(b * 0.5 + 0.6);
    p.turn = 0.9 * Math.sin(0.55 * t);
    p.armOut = [0.95 + 0.75 * Math.sin(b * 0.5), 0.95 - 0.75 * Math.sin(b * 0.5)];
    p.elbow = [0.9 + 0.5 * Math.cos(b * 0.5), 0.9 - 0.5 * Math.cos(b * 0.5)];
    p.leg = [0.2 + 0.18 * Math.sin(b * 0.5), 0.2 - 0.18 * Math.sin(b * 0.5)];
    p.knee = [0.42 + 0.25 * Math.sin(b * 0.5), 0.42 - 0.25 * Math.sin(b * 0.5)];
    p.legOut = [0.12, 0.12];
  }
  return p;
}
/** From 0 to 1 with no speed at either end: the sum of a sine squared. */
const spin = (k: number): number => k - Math.sin(2 * Math.PI * k) / (2 * Math.PI);
export function between(a: Pose, b: Pose, k: number): Pose {
  const m = (p: number, q: number): number => p + (q - p) * k;
  const two = (p: [number, number], q: [number, number]): [number, number] => [m(p[0], q[0]), m(p[1], q[1])];
  return { turn: m(a.turn, b.turn), sway: m(a.sway, b.sway), bob: m(a.bob, b.bob), lean: m(a.lean, b.lean), twist: m(a.twist, b.twist), armOut: two(a.armOut, b.armOut), armForth: two(a.armForth, b.armForth), elbow: two(a.elbow, b.elbow), leg: two(a.leg, b.leg), legOut: two(a.legOut, b.legOut), knee: two(a.knee, b.knee) };
}
const RADII = [0.12, 0.1, 0.108, 0.055, 0.045, 0.095, 0.042, 0.042, 0.035, 0.035, 0.07, 0.07, 0.05, 0.05];
export const figure = (): Capsule[] => RADII.map((r) => capsule([0, 0, 0], [0, 0, 0], r));
/** Puts the fourteen capsules where a pose has them. */
export function stand(body: Capsule[], p: Pose): void {
  const [ct, st] = [Math.cos(p.turn), Math.sin(p.turn)];
  // From the figure's own directions (x to its left, z ahead) into the world, `up` metres above the hips' pivot.
  const put = (to: V, x: number, y: number, z: number, upper: boolean): void => {
    if (upper) {
      // Chest and arms twist and lean over the hips.
      const [c, s] = [Math.cos(p.twist), Math.sin(p.twist)];
      [x, z] = [x * c + z * s, -x * s + z * c];
      const h = y - 1.0;
      x += h * Math.sin(p.lean);
      y = 1.0 + h * Math.cos(p.lean);
    }
    x += p.sway;
    y += p.bob;
    to[0] = x * ct + z * st;
    to[1] = y;
    to[2] = -x * st + z * ct;
  };
  const set = (i: number, a: V, b: V, upper: boolean): void => {
    put(body[i]!.a, ...a, upper);
    put(body[i]!.b, ...b, upper);
  };
  set(0, [-0.07, 0.94, 0], [0.07, 0.94, 0], false);
  set(1, [0, 1.02, 0], [0, 1.13, 0], true);
  set(2, [-0.06, 1.24, 0], [0.06, 1.24, 0], true);
  set(3, [-0.14, 1.375, 0], [0.14, 1.375, 0], true);
  set(4, [0, 1.42, 0], [0, 1.5, 0], true);
  set(5, [0, 1.6, 0.01], [0, 1.645, 0.01], true);
  for (const k of [0, 1] as const) {
    const side = k === 0 ? 1 : -1;
    const [out, forth, bent] = [p.armOut[k], p.armForth[k], p.elbow[k]];
    const from: V = [0.175 * side, 1.37, 0];
    const way: V = [side * Math.sin(out), -Math.cos(out) * Math.cos(forth), Math.cos(out) * Math.sin(forth)];
    const elbow: V = [from[0] + 0.27 * way[0], from[1] + 0.27 * way[1], from[2] + 0.27 * way[2]];
    // The lower arm bends towards the front.
    const [c, s] = [Math.cos(bent), Math.sin(bent)];
    const low: V = [way[0] * c, way[1] * c + s * 0.25 * Math.sin(out), way[2] * c + s];
    const l = Math.hypot(...low);
    set(6 + k, from, elbow, true);
    set(8 + k, elbow, [elbow[0] + (0.25 * low[0]) / l, elbow[1] + (0.25 * low[1]) / l, elbow[2] + (0.25 * low[2]) / l], true);
    const hip: V = [0.085 * side, 0.9, 0];
    const [leg, open, knee] = [p.leg[k], p.legOut[k], p.knee[k]];
    const kn: V = [hip[0] + 0.42 * Math.sin(open) * side, hip[1] - 0.42 * Math.cos(leg) * Math.cos(open), 0.42 * Math.sin(leg)];
    set(10 + k, hip, kn, false);
    set(12 + k, kn, [kn[0] + 0.4 * Math.sin(open) * side * 0.4, kn[1] - 0.4 * Math.cos(leg - knee), kn[2] + 0.4 * Math.sin(leg - knee)], false);
  }
}
