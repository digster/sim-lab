// The hull: the car's body meeting the ground itself. A raycast car's
// wheels are rays cast down the body's own axis, so they hold it up only
// while it is the right way up. Past its side they point at the sky, and
// with nothing else touching the ground the body fell through it and kept
// falling. Games give the chassis a collision shape for this, beside the
// wheels' rays; this is the smallest one.
//
// Points of the shell (car.ts: the body's box and the cabin), its corners
// and the middles of its long edges, are tested against the height field
// each step. Each one under the ground is a contact, solved as the wheels'
// friction is, by sequential impulses (Catto 2005) with the impulses summed
// over the passes:
//
//   along the normal   whatever impulse stops the point going further in,
//                      never pulling (the sum stays ≥ 0); a point hitting
//                      faster than 2 m/s bounces back at 15% of its speed
//   across it          whatever stops it sliding, inside μ times the normal
//                      impulse (body panels scraping the ground: μ 0.5)
//
// After the body moves, what is still under the ground is pushed out by
// moving the body (Body.shift), not by speeding it up: a push by velocity
// would throw the car off the ground with energy it never had. The push is
// limited to 5 m/s, so a body driven into one of the height field's sheer
// steps (the ramp's sides) rises onto it over a few steps, not in one.
//
// Upright, the sills ride 0.30 m above the ground and the hull touches it
// only when the springs bottom out (a hard landing) or the car rolls over.

import { SHELL } from "./car.ts";
import { add, cross, dot, normalize, scale, type V3 } from "./math.ts";
import type { Body } from "./rigid.ts";
import type { Ground } from "./terrain.ts";

/** The points of the shell tested against the ground, in the body's axes. */
export const HULL: V3[] = (() => {
  const [x0, y0, z0, x1, y1, z1] = SHELL.body;
  const [cx0, , cz0, cx1, cy1, cz1] = SHELL.cabin;
  const points: V3[] = [];
  for (const y of [y0, y1]) {
    for (const z of [z0, z1]) {
      // The body's corners and the middles of its long edges.
      for (const x of [x0, (x0 + x1) / 2, x1]) points.push([x, y, z]);
    }
  }
  // The cabin's roof.
  for (const x of [cx0, cx1]) for (const z of [cz0, cz1]) points.push([x, cy1, z]);
  return points;
})();

/** Body panels on the ground: friction coefficient; restitution, and the speed below which nothing bounces (m/s). */
const MU = 0.5;
const RESTITUTION = 0.15;
const BOUNCE_SPEED = 2;
/** Passes over the contacts; how far into the ground a point may sit before it is pushed out (m), the share pushed out each pass, and the fastest push (m/s). */
const PASSES = 6;
const SLOP = 0.002;
const SHARE = 0.4;
const FASTEST = 5;

interface Contact {
  point: V3;
  normal: V3;
  /** Two directions across the normal, and the inverse effective masses along all three (normal first). */
  across: [V3, V3];
  mass: [number, number, number];
  /** The normal speed the contact aims for (0, or a bounce), and the impulses summed over the passes (N s). */
  target: number;
  sum: [number, number, number];
}

export class Hull {
  /** How many of the hull's points were on the ground in the last step. */
  touching = 0;

  /**
   * The velocity pass: call it once the step's forces (and the wheels'
   * impulses) have acted on the velocities, before the body moves.
   */
  collide(body: Body, ground: Ground): void {
    const contacts: Contact[] = [];
    for (const local of HULL) {
      const point = body.toWorld(local);
      if (point[1] > ground.height(point[0], point[2])) continue;
      const normal = ground.normal(point[0], point[2]);
      const a = normalize(cross(normal, Math.abs(normal[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]));
      const b = cross(normal, a);
      const approach = dot(body.velocityAt(point), normal);
      contacts.push({
        point,
        normal,
        across: [a, b],
        mass: [1 / body.inverseMassAt(point, normal), 1 / body.inverseMassAt(point, a), 1 / body.inverseMassAt(point, b)],
        target: approach < -BOUNCE_SPEED ? -RESTITUTION * approach : 0,
        sum: [0, 0, 0],
      });
    }
    this.touching = contacts.length;
    for (let pass = 0; pass < PASSES; pass++) {
      for (const c of contacts) {
        // Along the normal: stop the point going in (or bounce it), never pull.
        const v = body.velocityAt(c.point);
        const n = Math.max(0, c.sum[0] + (c.target - dot(v, c.normal)) * c.mass[0]);
        body.impulse(scale(c.normal, n - c.sum[0]), c.point);
        c.sum[0] = n;
        // Across it: stop it sliding, inside the friction circle of what the normal carries.
        const u = body.velocityAt(c.point);
        let s = c.sum[1] - dot(u, c.across[0]) * c.mass[1];
        let t = c.sum[2] - dot(u, c.across[1]) * c.mass[2];
        const most = MU * n;
        const size = Math.hypot(s, t);
        if (size > most) {
          s *= most / size;
          t *= most / size;
        }
        body.impulse(add(scale(c.across[0], s - c.sum[1]), scale(c.across[1], t - c.sum[2])), c.point);
        c.sum[1] = s;
        c.sum[2] = t;
      }
    }
  }

  /**
   * The position pass: call it after the body moves. Pushes out what is
   * still under the ground by moving the body, a share at a time, no
   * faster than FASTEST over the step. Skipped when nothing touched at the
   * step's start (most steps): a point the motion took in is found by the
   * next step's velocity pass, a few millimetres deep.
   */
  separate(body: Body, ground: Ground, dt: number): void {
    if (this.touching === 0) return;
    const most = (FASTEST * dt) / 2;
    for (let pass = 0; pass < 2; pass++) {
      for (const local of HULL) {
        const point = body.toWorld(local);
        const below = ground.height(point[0], point[2]) - point[1];
        if (below <= SLOP) continue;
        const normal = ground.normal(point[0], point[2]);
        // How far in along the normal (the height field's depth is vertical).
        const push = Math.min(most, SHARE * (below - SLOP) * normal[1]);
        body.shift(scale(normal, push / body.inverseMassAt(point, normal)), point);
      }
    }
  }

  /** A line for the panel while the body touches the ground: a scrape, or a car on its side or roof. */
  describe(body: Body): string | null {
    if (this.touching === 0) return null;
    return body.axis([0, 1, 0])[1] < 0.5 ? "rolled over, lying on its body (R resets)" : "the body scrapes the ground";
  }
}
