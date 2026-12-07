// A pair of involute spur gears: their geometry, where their teeth touch,
// and what they do to speed and torque.
//
// Gear 1 (the pinion, z1 teeth) sits at the origin and turns anticlockwise,
// driving gear 2 (z2 teeth) at a distance a = r1 + r2 to its right. The
// teeth touch only on the line of action: through the pitch point P (where
// the pitch circles meet) at the pressure angle φ to their common tangent,
// tangent to both base circles. Contact begins where gear 2's tip circle
// crosses that line (the approach) and ends where gear 1's does (the
// recess); along it, the contact points move at the base circles' speed,
// rb1 ω1, one base pitch pb = 2π rb1 / z1 apart. How many pairs of teeth
// share the load on average is the contact ratio, path length / pb.
//
// Speed falls and torque rises by the ratio z2 / z1; power passes through
// less the mesh's friction (about 1%, mostly from sliding: the teeth roll
// on each other only at the pitch point, and slide at (ω1 + ω2)·|s| a
// distance s from it).

import { type GearSpec, radii } from "../shared/involute.ts";

export interface Pair {
  g1: GearSpec;
  g2: GearSpec;
  /** Pitch, base and tip radii of each gear (m), and the centre distance (m). */
  r1: ReturnType<typeof radii>;
  r2: ReturnType<typeof radii>;
  centre: number;
  /** Base pitch (m): the spacing of contact points along the line of action. */
  basePitch: number;
  /** Lengths of the path of contact before and after the pitch point (m). */
  approach: number;
  recess: number;
  contactRatio: number;
  /** Speed ratio ω1 / ω2 = torque ratio (before losses) = z2 / z1. */
  ratio: number;
}

export function pair(z1: number, z2: number, module: number, pressure: number): Pair {
  const g1 = { teeth: z1, module, pressure };
  const g2 = { teeth: z2, module, pressure };
  const r1 = radii(g1);
  const r2 = radii(g2);
  const basePitch = (2 * Math.PI * r1.base) / z1;
  const approach = Math.sqrt(r2.tip ** 2 - r2.base ** 2) - r2.base * Math.tan(pressure);
  const recess = Math.sqrt(r1.tip ** 2 - r1.base ** 2) - r1.base * Math.tan(pressure);
  return {
    g1,
    g2,
    r1,
    r2,
    centre: r1.pitch + r2.pitch,
    basePitch,
    approach,
    recess,
    contactRatio: (approach + recess) / basePitch,
    ratio: z2 / z1,
  };
}

/** The line of action's direction (unit, from the approach towards the recess). */
export function lineOfAction(p: Pair): [number, number] {
  return [Math.sin(p.g1.pressure), Math.cos(p.g1.pressure)];
}

/** Where a contact at distance s along the line of action is (m, gear 1's centre at the origin, y up). */
export function contactPoint(p: Pair, s: number): [number, number] {
  const [dx, dy] = lineOfAction(p);
  return [p.r1.pitch + s * dx, s * dy];
}

/**
 * The contacts when gear 1 has turned by θ1 (rad, anticlockwise from tooth 0
 * pointing at gear 2): distances along the line of action from the pitch
 * point, one base pitch apart, moving at rb1 per radian. At θ1 = 0 the
 * leading flank of tooth 0 meets the line a quarter of a base pitch past P.
 */
export function contacts(p: Pair, theta1: number): number[] {
  const first = p.basePitch / 4 + p.r1.base * theta1;
  const start = first - Math.ceil((first + p.approach) / p.basePitch) * p.basePitch;
  const out: number[] = [];
  for (let s = start; s <= p.recess + 1e-12; s += p.basePitch) if (s >= -p.approach - 1e-12) out.push(s);
  return out;
}

/** Gear 2's rotation for gear 1's θ1 (rad): turned the other way, z1/z2 as far, teeth meshed. */
export function follower(p: Pair, theta1: number): number {
  // meshExternal with gear 2 straight to the right (β = 0).
  return Math.PI + (p.g1.teeth * -theta1 - Math.PI) / p.g2.teeth;
}

/** The mesh's efficiency: 1% lost, a typical figure for ground spur gears. */
export const EFFICIENCY = 0.99;
