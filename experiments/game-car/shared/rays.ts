// Raycast suspension, as most driving games build their cars: the body is
// one rigid body, and each wheel is only a ray cast down the suspension's
// axis from its mount. Where the ray meets the ground, a wheel's radius
// above it, is where the wheel sits; the spring and damper push the body
// up at the mount by how far that is from the spring's rest length.
//
// One ray finds only the ground straight below the wheel's centre, so a
// kerb is nothing until the centre is over it, and then the wheel jumps up
// onto it in one step. A fan of rays treats the wheel as a circle: rays at
// angles round its lower half, each finding where the circle would first
// touch the ground in that direction, the wheel resting on the first. The
// front of the circle meets the kerb's edge first and the wheel rolls up.

import { CAR, MOUNTS } from "./car.ts";
import { add, axisAngle, cross, dot, madd, normalize, rotate, scale, sub, type V3 } from "./math.ts";
import type { Body } from "./rigid.ts";
import type { Ground } from "./terrain.ts";

/** Where a wheel is: its suspension's length (m), its contact point and normal on the ground, its centre, its forward and right directions. */
export interface Contact {
  touching: boolean;
  length: number;
  point: V3;
  normal: V3;
  centre: V3;
  forward: V3;
  right: V3;
}

/** The fan's angles from straight down, in the wheel's plane (rad). */
const FAN = [-60, -45, -30, -15, 0, 15, 30, 45, 60].map((a) => (a * Math.PI) / 180);

/**
 * Casts wheel i's ray (or fan) from its mount down the body's y axis,
 * steered by `steer` (rad, + right) about it.
 */
export function cast(body: Body, i: number, steer: number, fan: boolean, ground: Ground): Contact {
  const mount = body.toWorld(MOUNTS[i]!);
  const down = body.axis([0, -1, 0]);
  const turn = axisAngle([0, 1, 0], -steer);
  const forward = body.axis(rotate(turn, [1, 0, 0]));
  const right = body.axis(rotate(turn, [0, 0, 1]));
  const longest = CAR.rest + CAR.travel;
  // For one direction a (from straight down, + forward), the suspension
  // length at which the circle's point that way meets the ground.
  const meet = (a: number): number | null => {
    const offset = add(scale(down, CAR.radius * Math.cos(a)), scale(forward, CAR.radius * Math.sin(a)));
    const gap = (l: number): number => {
      const p = add(madd(mount, down, l), offset);
      return p[1] - ground.height(p[0], p[2]);
    };
    if (gap(longest) > 0) return null;
    let lo = -0.3;
    let hi = longest;
    if (gap(lo) < 0) return lo;
    for (let k = 0; k < 24; k++) {
      const mid = (lo + hi) / 2;
      if (gap(mid) > 0) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  };
  let best: number | null = null;
  let angle = 0;
  for (const a of fan ? FAN : [0]) {
    const l = meet(a);
    if (l !== null && (best === null || l < best)) {
      best = l;
      angle = a;
    }
  }
  const length = best ?? longest;
  const centre = madd(mount, down, length);
  const point = add(centre, add(scale(down, CAR.radius * Math.cos(angle)), scale(forward, CAR.radius * Math.sin(angle))));
  // The ground's normal where the wheel touches (at a kerb's edge it leans
  // back, as the edge pushes back; the touching ray's own direction leans
  // ±15° on any rolling ground and skews the friction).
  const normal = ground.normal(point[0], point[2]);
  return { touching: best !== null, length, point, normal, centre, forward, right };
}

/** The spring and damper's push (N, along the body's up) for a suspension length and its rate; bump stops at the ends of travel. */
export function springForce(length: number, rate: number): number {
  let f = CAR.spring * (CAR.rest - length) - CAR.damper * rate;
  const short = CAR.rest - CAR.travel;
  if (length < short) f += 20 * CAR.spring * (short - length);
  return Math.max(0, f);
}

/** The contact's frame on the ground: forward and right in the ground's plane. */
export function groundFrame(c: Contact): { forward: V3; right: V3 } {
  const f = normalize(sub(c.forward, scale(c.normal, dot(c.forward, c.normal))));
  return { forward: f, right: cross(f, c.normal) };
}
