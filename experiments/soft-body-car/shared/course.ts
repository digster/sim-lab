// The proving ground: flat ground with, along the x axis, a kerb stone
// across the road, a kicker ramp, a concrete wall at the end, and to one
// side a pole. Each is a solid the nodes collide with: a node inside one is
// pushed out along the face it is least deep behind, by a spring and damper
// scaled to its mass (so every node's contact vibrates at the same rate,
// safely below the step's limit), with Coulomb friction along the face.
//
// The pole is thin enough to pass between two nodes, so beams meet it too:
// a beam whose middle reaches into it is pushed out at that point, the
// force shared between its two nodes by how near the point is to each.
//
// Friction is applied after every other force on the node is known, so a
// node that can stick does stick: the friction cancels its sliding speed and
// the sideways pull of its beams together, up to μ times the contact's
// normal force (pulling only the speed to zero would let a light node creep
// under a steady pull, a little each step).

import { NodeBeam, type V3 } from "./nodebeam.ts";

/** Where things are (m). The kerb's face, the ramp's foot and the wall's face along x; the pole's centre. */
export const KERB = { x: 30, depth: 0.3, height: 0.15, halfWidth: 6 };
export const RAMP = { x: 60, length: 9, height: 1.1, halfWidth: 3 };
export const WALL = { x: 125, thickness: 1, height: 2.2, halfWidth: 8 };
export const POLE = { x: 70, z: -18, radius: 0.15, height: 4 };

/** The contacts' vibration rate (rad/s) and damping ratio, and the ground's friction. */
const RATE = 700;
const DAMPING = 0.4;
export const SURFACE_MU = 1.0;

/**
 * A run: where the car starts (heading along +x), the line its driver
 * holds (z, m), or a circle (centre x, z and radius, m) for the free drive,
 * and the speed it holds (m/s). After a crash the driver brakes, unless
 * `drives on`: then it lets go of the wheel and holds its speed, so a bent
 * corner's pull shows.
 */
export interface Run {
  start: V3;
  line: number;
  circle?: [number, number, number];
  speed: number;
  drivesOn?: boolean;
}

export const RUNS: Record<string, Run> = {
  "Kerb, ramp and wall": { start: [0, 0, 0], line: 0, speed: 55 / 3.6 },
  "Into the pole": { start: [0, 0, POLE.z + 0.45], line: POLE.z + 0.45, speed: 50 / 3.6 },
  "Clip the pole": { start: [0, 0, POLE.z + 0.9], line: POLE.z + 0.9, speed: 50 / 3.6, drivesOn: true },
  "Free drive": { start: [20, 0, -40], line: -40, circle: [20, -65, 25], speed: 40 / 3.6 },
};

/** How deep a point is inside the solids, and the way out (unit normal); null if it is in none. */
export function inside(x: number, y: number, z: number): { depth: number; n: V3 } | null {
  let best: { depth: number; n: V3 } | null = null;
  const consider = (depth: number, n: V3): void => {
    if (depth > 0 && (best === null || depth < best.depth)) best = { depth, n };
  };
  // The ground.
  if (y < 0) best = { depth: -y, n: [0, 1, 0] };
  // A box: the least of its faces' depths, if inside every one.
  const box = (x0: number, x1: number, y1: number, hz: number): void => {
    if (x < x0 || x > x1 || y > y1 || Math.abs(z) > hz || y < -0.5) return;
    const faces: [number, V3][] = [
      [x - x0, [-1, 0, 0]],
      [x1 - x, [1, 0, 0]],
      [y1 - y, [0, 1, 0]],
      [hz - Math.abs(z), [0, 0, Math.sign(z) || 1]],
    ];
    let face = faces[0]!;
    for (const fc of faces) if (fc[0] < face[0]) face = fc;
    best = null;
    consider(face[0], face[1]);
  };
  box(KERB.x, KERB.x + KERB.depth, KERB.height, KERB.halfWidth);
  box(WALL.x, WALL.x + WALL.thickness, WALL.height, WALL.halfWidth);
  // The ramp: a wedge under the plane rising from its foot, with a sheer back face.
  if (x > RAMP.x && x < RAMP.x + RAMP.length && Math.abs(z) < RAMP.halfWidth && y > -0.5) {
    const slope = RAMP.height / RAMP.length;
    const top = slope * (x - RAMP.x);
    if (y < top) {
      const l = Math.hypot(1, slope);
      const faces: [number, V3][] = [
        [(top - y) / l, [-slope / l, 1 / l, 0]],
        [RAMP.x + RAMP.length - x, [1, 0, 0]],
        [RAMP.halfWidth - Math.abs(z), [0, 0, Math.sign(z) || 1]],
      ];
      let face = faces[0]!;
      for (const fc of faces) if (fc[0] < face[0]) face = fc;
      best = null;
      consider(face[0], face[1]);
    }
  }
  // The pole: a cylinder, pushed out sideways.
  const px = x - POLE.x;
  const pz = z - POLE.z;
  const r = Math.hypot(px, pz);
  if (r < POLE.radius && y < POLE.height && y > -0.5) {
    best = null;
    consider(POLE.radius - r, r > 1e-9 ? [px / r, 0, pz / r] : [1, 0, 0]);
  }
  return best;
}

/** The height of the surface under (x, z), and its normal: what a ray from above meets. */
export function surface(x: number, z: number): { height: number; n: V3 } {
  let height = 0;
  let n: V3 = [0, 1, 0];
  if (x >= KERB.x && x <= KERB.x + KERB.depth && Math.abs(z) <= KERB.halfWidth) height = KERB.height;
  if (x >= WALL.x && x <= WALL.x + WALL.thickness && Math.abs(z) <= WALL.halfWidth) height = WALL.height;
  if (x > RAMP.x && x < RAMP.x + RAMP.length && Math.abs(z) < RAMP.halfWidth) {
    const slope = RAMP.height / RAMP.length;
    height = slope * (x - RAMP.x);
    const l = Math.hypot(1, slope);
    n = [-slope / l, 1 / l, 0];
  }
  return { height, n };
}

/**
 * Adds the solids' contact forces to every node (call it after every other
 * force is in): a spring and damper along the way out, and friction along
 * the face up to μ times that; counts the work they store and dissipate.
 */
export function collide(nb: NodeBeam, dt: number): void {
  const { x, v, f, m, mu } = nb;
  let stored = 0;
  for (let i = 0; i < nb.nodes; i++) {
    const p = 3 * i;
    const hit = inside(x[p]!, x[p + 1]!, x[p + 2]!);
    if (hit === null) continue;
    const mass = m[i]!;
    const k = mass * RATE * RATE;
    const c = 2 * DAMPING * mass * RATE;
    const [nx, ny, nz] = hit.n;
    const vn = v[p]! * nx + v[p + 1]! * ny + v[p + 2]! * nz;
    const damping = vn < 0 ? -c * vn : 0;
    const normal = k * hit.depth + damping;
    stored += 0.5 * k * hit.depth * hit.depth;
    // Friction: what it takes to stop the sliding and hold the node against
    // its other sideways forces this step, up to μ N.
    const tx = v[p]! - vn * nx;
    const ty = v[p + 1]! - vn * ny;
    const tz = v[p + 2]! - vn * nz;
    const fn = f[p]! * nx + f[p + 1]! * ny + f[p + 2]! * nz;
    const gx = f[p]! - fn * nx;
    const gy = f[p + 1]! - fn * ny;
    const gz = f[p + 2]! - fn * nz;
    let hx = -(mass * tx) / dt - gx;
    let hy = -(mass * ty) / dt - gy;
    let hz = -(mass * tz) / dt - gz;
    const want = Math.sqrt(hx * hx + hy * hy + hz * hz);
    const most = mu[i]! * SURFACE_MU * normal;
    if (want > most) {
      hx *= most / want;
      hy *= most / want;
      hz *= most / want;
    }
    const spring = k * hit.depth;
    f[p] = f[p]! + spring * nx;
    f[p + 1] = f[p + 1]! + spring * ny;
    f[p + 2] = f[p + 2]! + spring * nz;
    nb.resist(i, damping * nx + hx, damping * ny + hy, damping * nz + hz);
  }
  nb.contactStored = stored;
}

/**
 * Pushes beams out of the pole: for each beam passing within the pole's
 * radius between its ends (the ends themselves are nodes, met in
 * `collide`), a spring and damper at the nearest point, shared between the
 * ends. Call it after `collide`.
 */
export function collidePole(nb: NodeBeam): void {
  const { x, v, m, a, b, broken } = nb;
  const reach = 3;
  for (let i = 0; i < a.length; i++) {
    if (broken[i]) continue;
    const p = 3 * a[i]!;
    const q = 3 * b[i]!;
    if (Math.abs(x[p]! - POLE.x) > reach || Math.abs(x[p + 2]! - POLE.z) > reach) continue;
    // The nearest point to the pole's axis, seen from above.
    const ex = x[q]! - x[p]!;
    const ez = x[q + 2]! - x[p + 2]!;
    const ll = ex * ex + ez * ez;
    if (ll < 1e-9) continue;
    const t = ((POLE.x - x[p]!) * ex + (POLE.z - x[p + 2]!) * ez) / ll;
    if (t <= 0.02 || t >= 0.98) continue;
    const y = x[p + 1]! + t * (x[q + 1]! - x[p + 1]!);
    if (y < 0 || y > POLE.height) continue;
    const px = x[p]! + t * ex - POLE.x;
    const pz = x[p + 2]! + t * ez - POLE.z;
    const r = Math.hypot(px, pz);
    if (r >= POLE.radius || r < 1e-9) continue;
    const nx = px / r;
    const nz = pz / r;
    const mass = (m[a[i]!]! + m[b[i]!]!) / 2;
    const k = mass * RATE * RATE;
    const c = 2 * DAMPING * mass * RATE;
    const vn = ((1 - t) * v[p]! + t * v[q]!) * nx + ((1 - t) * v[p + 2]! + t * v[q + 2]!) * nz;
    const spring = k * (POLE.radius - r);
    const damping = vn < 0 ? -c * vn : 0;
    nb.contactStored += 0.5 * k * (POLE.radius - r) ** 2;
    for (const [node, share] of [
      [a[i]!, 1 - t],
      [b[i]!, t],
    ] as const) {
      nb.f[3 * node] = nb.f[3 * node]! + share * spring * nx;
      nb.f[3 * node + 2] = nb.f[3 * node + 2]! + share * spring * nz;
      nb.resist(node, share * damping * nx, 0, share * damping * nz);
    }
  }
}

/** The ground contact's elastic energy at the nodes' current places (J). */
export function contactEnergy(nb: NodeBeam): number {
  let s = 0;
  for (let i = 0; i < nb.nodes; i++) {
    const hit = inside(nb.x[3 * i]!, nb.x[3 * i + 1]!, nb.x[3 * i + 2]!);
    if (hit) s += 0.5 * nb.m[i]! * RATE * RATE * hit.depth * hit.depth;
  }
  return s;
}
