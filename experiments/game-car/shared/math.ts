// Small vector and quaternion helpers for the Game Car Physics bodies.
// Vectors are [x, y, z] with y up; quaternions are [w, x, y, z].

export type V3 = [number, number, number];
export type Quat = [number, number, number, number];

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export function normalize(a: V3): V3 {
  const l = length(a);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
}
/** a + b s */
export const madd = (a: V3, b: V3, s: number): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];

export function qmul(a: Quat, b: Quat): Quat {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
}

export const conj = (q: Quat): Quat => [q[0], -q[1], -q[2], -q[3]];

export function qnormalize(q: Quat): Quat {
  const l = Math.hypot(q[0], q[1], q[2], q[3]);
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}

/** Rotates v by q. */
export function rotate(q: Quat, v: V3): V3 {
  const [w, x, y, z] = q;
  // t = 2 q.xyz × v; v' = v + w t + q.xyz × t
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}

/** Rotates v by the inverse of q. */
export const unrotate = (q: Quat, v: V3): V3 => rotate(conj(q), v);

export function axisAngle(axis: V3, angle: number): Quat {
  const n = normalize(axis);
  const s = Math.sin(angle / 2);
  return [Math.cos(angle / 2), n[0] * s, n[1] * s, n[2] * s];
}

/** q advanced by a world-frame angular velocity w over dt (the exact rotation for constant w). */
export function spinBy(q: Quat, w: V3, dt: number): Quat {
  const angle = length(w) * dt;
  if (angle < 1e-12) return q;
  return qnormalize(qmul(axisAngle(w, angle), q));
}

/**
 * The rotation taking the car's axes (x forward, y up, z right) to a
 * heading and a tilt to an up vector. The heading is + anticlockwise seen
 * from above, forward (cos ψ, 0, −sin ψ): the right-handed turn about +y,
 * which takes +x towards −z. (A steering angle, + to the right, is the
 * opposite turn: axisAngle([0, 1, 0], −steer).)
 */
export function headingUp(heading: number, up: V3): Quat {
  const yaw = axisAngle([0, 1, 0], heading);
  const u = normalize(up);
  const c = cross([0, 1, 0], u);
  const s = length(c);
  if (s < 1e-9) return yaw;
  return qnormalize(qmul(axisAngle(c, Math.asin(Math.min(1, s))), yaw));
}
