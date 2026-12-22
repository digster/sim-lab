// What the arm is given to do: a list of places for the hand, each with the
// way it should point, and how it gets from one to the next.

import { about, compose, type Goal, type Turn, type V3 } from "./chain.ts";
import { random } from "../shared/kit.ts";

/** The hand pointing straight down, turned by an angle about the vertical. The hand's own y axis runs out between its fingers. */
export function down(yaw: number): Turn {
  return compose(about([0, 1, 0], yaw), [[1, 0, 0], [0, -1, 0], [0, 0, -1]]);
}
export interface Move {
  to: Goal;
  /** Fingers' opening at the end (m), and a box taken or put down there. */
  open: number;
  take?: number;
  put?: number;
  /** A line is drawn on the way. */
  ink?: boolean;
  /** Slower for close work. */
  care: number;
}
export const BOX = 0.11;
export interface Box {
  at: V3;
  yaw: number;
  colour: V3;
}
const TINTS: V3[] = [[0.24, 0.53, 0.9], [0.92, 0.42, 0.18], [0.12, 0.68, 0.5], [0.93, 0.7, 0.15], [0.62, 0.42, 0.85], [0.9, 0.36, 0.55]];

/** Boxes lying about on the left; a pyramid to build on the right. */
export function yard(seed: number, count = 10): { boxes: Box[]; stack: { at: V3; yaw: number }[] } {
  const rand = random(seed);
  const boxes: Box[] = [];
  for (let k = 0; boxes.length < count && k < 4000; k++) {
    const at: V3 = [-0.3 + 1.05 * rand(), BOX / 2, 0.34 + 0.56 * rand()];
    const r = Math.hypot(at[0], at[2]);
    if (r < 0.46 || r > 0.95 || boxes.some((b) => Math.hypot(b.at[0] - at[0], b.at[2] - at[2]) < BOX * 1.6)) continue;
    boxes.push({ at, yaw: (rand() - 0.5) * Math.PI * 0.5, colour: TINTS[boxes.length % TINTS.length]! });
  }
  const stack: { at: V3; yaw: number }[] = [];
  for (let level = 0; level < 4; level++) {
    for (let i = 0; i < 4 - level; i++) stack.push({ at: [0.42 + (i + level / 2) * (BOX + 0.012), BOX * (level + 0.5), -0.52], yaw: 0 });
  }
  return { boxes, stack: stack.slice(0, count) };
}
/** Over it, down, take, up; over the place, down, put, up. */
export function carry(k: number, from: { at: V3; yaw: number }, to: { at: V3; yaw: number }): Move[] {
  const over = (p: { at: V3; yaw: number }, h: number): Goal => ({ at: [p.at[0], p.at[1] + h, p.at[2]], turn: down(p.yaw) });
  return [
    { to: over(from, 0.2), open: 0.15, care: 1 },
    { to: over(from, 0.015), open: 0.15, care: 1.3 },
    { to: over(from, 0.015), open: BOX, take: k, care: 1 },
    { to: over(from, 0.26), open: BOX, care: 1 },
    { to: over({ at: [to.at[0], Math.max(to.at[1], 0.2), to.at[2]], yaw: to.yaw }, 0.24), open: BOX, care: 1 },
    { to: over(to, 0.016), open: BOX, care: 1.6 },
    { to: over(to, 0.016), open: 0.15, put: k, care: 1 },
    { to: over(to, 0.2), open: 0.15, care: 1 },
  ];
}
/**
 * A drawing board in front of the arm: its middle, its size, and how far it
 * leans back from upright (radians). Nearly flat, the wrist works bent.
 * Steep, the pen points along the forearm, and joints 4 and 6 turn about the
 * same line: the arm's blind spot.
 */
export const BOARD = { at: [0.7, 0.4, 0] as V3, wide: 0.8, tall: 0.62, lean: 1.2 };
export function onBoard(u: number, v: number, lift: number): Goal {
  const { lean, at } = BOARD;
  const up: V3 = [Math.sin(lean), Math.cos(lean), 0];
  const out: V3 = [-Math.cos(lean), Math.sin(lean), 0];
  const x: V3 = [0, 0, 1];
  // The hand points into the board: its y along −out.
  const y: V3 = [-out[0], -out[1], -out[2]];
  const z: V3 = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  return { at: [at[0] + up[0] * v + out[0] * lift, at[1] + up[1] * v + out[1] * lift, at[2] + u], turn: [x, y, z] };
}
/** A flower of so many petals, once round. */
export function flower(petals: number, points = 160): [number, number][] {
  return Array.from({ length: points + 1 }, (_, i) => {
    const a = (i / points) * Math.PI * 2;
    const r = 0.155 + 0.085 * Math.cos(petals * a);
    return [r * Math.cos(a) * 1.15, r * Math.sin(a)];
  });
}
/** A turn part of the way from one to another. */
export function part(a: Turn, w: V3, share: number): Turn {
  const angle = Math.hypot(...w);
  return angle < 1e-9 ? a : compose(about([w[0] / angle, w[1] / angle, w[2] / angle], angle * share), a);
}
