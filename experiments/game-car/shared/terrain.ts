// The ground the Game Car Physics cars drive on: a height field y = h(x, z)
// with a stadium circuit on it (two 120 m straights joined by half circles
// of 40 m), and on the circuit:
//
//   hills      gentle rolling ground everywhere, up to ±0.8 m
//   a ramp     on the north straight: 10 m rising to 1.1 m, then a drop
//   a banked   end: the east half circle tilted 20° about its centre line,
//              up to the outside
//   a kerb     across the south straight: a 12 cm step, 1.2 m long
//
// The hills fade out at the edge of the detailed ground (DETAIL) to a flat
// plain that goes on for ever, so a car driven off into the distance stays
// on ground that is drawn.
//
// Heights are measured from the circuit: its centre line, the distance s
// along it (from the middle of the south straight, anticlockwise seen from
// above, so the car drives east first) and the offset d across it (+ to
// the outside). Driving positions come from the same functions.

import type { V3 } from "./math.ts";

export const STRAIGHT = 120;
export const RADIUS = 40;
export const LAP = 2 * STRAIGHT + 2 * Math.PI * RADIUS;
/** Where the features are along the lap (m). */
export const RAMP = { start: STRAIGHT + Math.PI * RADIUS + 30, length: 10, height: 1.1 };
export const KERB = { start: 30, length: 1.2, height: 0.12 };
const BANK = Math.tan((20 * Math.PI) / 180);

/**
 * The ground drawn in detail: |x| ≤ 130 m, |z| ≤ 75 m, at least 20 m beyond
 * the circuit's verges (which end at |x| 109, |z| 49). The hills fade out
 * over its last 15 m to a plain at height 0, drawn as one flat ring round
 * it. (The hills once went on undrawn, so a car driven off the edge ran on
 * over empty sky.)
 */
export const DETAIL = { x: 130, z: 75 };
const FADE = 15;

function smooth(x: number, a: number, b: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** How much of the hills is left at (x, z): 1 well inside the detailed ground, 0 from a metre inside its edge outwards. */
function hills(x: number, z: number): number {
  const ox = Math.abs(x) - (DETAIL.x - FADE);
  const oz = Math.abs(z) - (DETAIL.z - FADE);
  if (ox <= 0 && oz <= 0) return 1;
  return 1 - smooth(Math.hypot(Math.max(0, ox), Math.max(0, oz)), 0, FADE - 1);
}

/** Where a point is on the circuit: distance along s, offset across d (+ outside), and which part. */
export function locate(x: number, z: number): { s: number; d: number; part: "south" | "east" | "north" | "west" } {
  const half = STRAIGHT / 2;
  // South straight runs along z = +R from x = 0 eastwards (the lap starts at its middle).
  if (x >= half) {
    const a = Math.atan2(-z, x - half); // 0 at the east end's middle, + going north
    const along = STRAIGHT / 2 + (a + Math.PI / 2) * RADIUS;
    return { s: along, d: Math.hypot(x - half, z) - RADIUS, part: "east" };
  }
  if (x <= -half) {
    const a = Math.atan2(z, -half - x); // + going south
    const along = 1.5 * STRAIGHT + Math.PI * RADIUS + (a + Math.PI / 2) * RADIUS;
    return { s: along, d: Math.hypot(x + half, z) - RADIUS, part: "west" };
  }
  if (z >= 0) return { s: x >= 0 ? x : LAP + x, d: z - RADIUS, part: "south" };
  return { s: STRAIGHT / 2 + Math.PI * RADIUS + (half - x), d: -z - RADIUS, part: "north" };
}

/** The circuit's centre line at a distance along it: position (x, z) and heading (rad, 0 = east, + anticlockwise from above). */
export function along(s: number): { x: number; z: number; heading: number } {
  const l = ((s % LAP) + LAP) % LAP;
  const half = STRAIGHT / 2;
  if (l < half) return { x: l, z: RADIUS, heading: 0 };
  if (l < half + Math.PI * RADIUS) {
    const a = (l - half) / RADIUS - Math.PI / 2;
    return { x: half + RADIUS * Math.cos(a), z: -RADIUS * Math.sin(a), heading: a + Math.PI / 2 };
  }
  if (l < 1.5 * STRAIGHT + Math.PI * RADIUS) return { x: half - (l - half - Math.PI * RADIUS), z: -RADIUS, heading: Math.PI };
  if (l < 1.5 * STRAIGHT + 2 * Math.PI * RADIUS) {
    const a = (l - 1.5 * STRAIGHT - Math.PI * RADIUS) / RADIUS - Math.PI / 2;
    return { x: -half - RADIUS * Math.cos(a), z: RADIUS * Math.sin(a), heading: a + (3 * Math.PI) / 2 };
  }
  return { x: l - LAP, z: RADIUS, heading: 2 * Math.PI };
}

/** The ground's height (m) at (x, z). */
export function height(x: number, z: number): number {
  let h = hills(x, z) * (0.8 * Math.sin(x / 19) * Math.sin(z / 23) + 0.3 * Math.sin((x + z) / 11));
  const { s, d, part } = locate(x, z);
  if (Math.abs(d) < 9) {
    // The road: smoothed towards a gentler copy of the hills within 9 m.
    const road = 1 - smooth(Math.abs(d), 6, 9);
    h -= road * 0.3 * Math.sin((x + z) / 11);
    if (part === "east") h += road * Math.max(-7, Math.min(7, d)) * BANK * smooth(s, STRAIGHT / 2, STRAIGHT / 2 + 15) * (1 - smooth(s, STRAIGHT / 2 + Math.PI * RADIUS - 15, STRAIGHT / 2 + Math.PI * RADIUS));
    if (part === "north" && s > RAMP.start && s < RAMP.start + RAMP.length && Math.abs(d) < 6) h += (RAMP.height * (s - RAMP.start)) / RAMP.length;
    if (part === "south" && s > KERB.start && s < KERB.start + KERB.length && Math.abs(d) < 6) h += KERB.height;
  }
  return h;
}

/** The ground's normal at (x, z), from its heights 5 cm apart. */
export function normal(x: number, z: number): V3 {
  const e = 0.05;
  const hx = (height(x + e, z) - height(x - e, z)) / (2 * e);
  const hz = (height(x, z + e) - height(x, z - e)) / (2 * e);
  const l = Math.hypot(hx, 1, hz);
  return [-hx / l, 1 / l, -hz / l];
}

/** A plain slope rising to +x at a gradient (for the tests). */
export function slope(gradient: number): { height: (x: number, z: number) => number; normal: (x: number, z: number) => V3 } {
  const l = Math.hypot(gradient, 1);
  return { height: (x) => gradient * x, normal: () => [-gradient / l, 1 / l, 0] };
}

/** The ground a car drives on: its height and normal functions. */
export interface Ground {
  height(x: number, z: number): number;
  normal(x: number, z: number): V3;
}

export const CIRCUIT: Ground = { height, normal };

/**
 * The ground's tilt under a car's four wheels (the front 1.25 m ahead, the
 * rear 1.35 m behind, 0.775 m either side) at a heading: the normal of the
 * plane through them, for placing a car (one point's normal is
 * meaningless on a kerb's edge).
 */
export function footprint(ground: Ground, x: number, z: number, heading: number): V3 {
  const fx = Math.cos(heading);
  const fz = -Math.sin(heading);
  const at = (a: number, r: number): number => ground.height(x + fx * a - fz * r, z + fz * a + fx * r);
  const pitch = (at(1.25, -0.775) + at(1.25, 0.775) - at(-1.35, -0.775) - at(-1.35, 0.775)) / 2 / 2.6;
  const roll = (at(1.25, 0.775) + at(-1.35, 0.775) - at(1.25, -0.775) - at(-1.35, -0.775)) / 2 / 1.55;
  const n: V3 = [-pitch * fx + roll * fz, 1, -pitch * fz - roll * fx];
  const l = Math.hypot(...n);
  return [n[0] / l, n[1] / l, n[2] / l];
}
export const FLAT: Ground = { height: () => 0, normal: () => [0, 1, 0] };
