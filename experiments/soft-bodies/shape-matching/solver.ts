// Shape matching (Müller, Heidelberger, Teschner and Gross, "Meshless
// Deformations Based on Shape Matching", 2005): no springs at all.
//
// Each step, find the rigid motion that best matches the particles' rest
// shape to where they are now (least squares): the centre of mass c and a
// rotation R. Those give each particle a goal, g = R (x⁰ − c⁰) + c, where
// it would be if the body were rigid; pull every particle part of the way
// there (`stiffness` α):
//   v ← v + α (g − x) / h + h a,   x ← x + h v.
// The rotation is the rotational part of A = Σ m (x − c)(x⁰ − c⁰)ᵀ, found
// by Müller et al.'s iterative method (2016): start from last step's
// rotation and turn it towards A a few times. Blending R with the best
// linear map (A normalised to keep volume) by β lets the body stretch and
// shear as well as wobble.
//
// It can never invert or tangle: whatever happens, every particle is pulled
// towards a copy of the rest shape. But one cluster means one rigid shape to
// return to: the cube wobbles as a whole, without local dents.

import type { Body } from "../shared/body.ts";
import { GRAVITY } from "../shared/body.ts";

let q = [0, 0, 0, 1]; // the rotation, as a quaternion (x, y, z, w)
let restCentred: Float32Array | null = null;
let Aqq: number[] = [];

type M3 = number[]; // row-major 3×3

function quatToMatrix(qq: number[]): M3 {
  const [x, y, z, w] = qq as [number, number, number, number];
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
  ];
}

function column(m: M3, c: number): [number, number, number] {
  return [m[c]!, m[3 + c]!, m[6 + c]!];
}

function cross(a: number[], b: number[]): [number, number, number] {
  return [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
}

function dot(a: number[], b: number[]): number {
  return a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
}

/** Rotates quaternion q towards the rotational part of A (Müller, Bender,
 * Chentanez and Macklin, "A Robust Method to Extract the Rotational Part of
 * Deformations", 2016). */
function extractRotation(A: M3, iterations: number): void {
  for (let it = 0; it < iterations; it++) {
    const R = quatToMatrix(q);
    const r0 = column(R, 0), r1 = column(R, 1), r2 = column(R, 2);
    const a0 = column(A, 0), a1 = column(A, 1), a2 = column(A, 2);
    const c0 = cross(r0, a0), c1 = cross(r1, a1), c2 = cross(r2, a2);
    const omega = [c0[0] + c1[0] + c2[0], c0[1] + c1[1] + c2[1], c0[2] + c1[2] + c2[2]];
    const scale = 1 / (Math.abs(dot(r0, a0) + dot(r1, a1) + dot(r2, a2)) + 1e-9);
    const wx = omega[0]! * scale, wy = omega[1]! * scale, wz = omega[2]! * scale;
    const angle = Math.hypot(wx, wy, wz);
    if (angle < 1e-9) break;
    const s = Math.sin(angle / 2) / angle;
    const dq = [wx * s, wy * s, wz * s, Math.cos(angle / 2)];
    // q ← dq · q
    const [ax, ay, az, aw] = dq as [number, number, number, number];
    const [bx, by, bz, bw] = q as [number, number, number, number];
    q = [
      aw * bx + ax * bw + ay * bz - az * by,
      aw * by - ax * bz + ay * bw + az * bx,
      aw * bz + ax * by - ay * bx + az * bw,
      aw * bw - ax * bx - ay * by - az * bz,
    ];
    const len = Math.hypot(q[0]!, q[1]!, q[2]!, q[3]!);
    q = q.map((c) => c / len);
  }
}

function invert3(m: M3): M3 {
  const [a, b, c, d, e, f, g, h, i] = m as [number, number, number, number, number, number, number, number, number];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  const s = 1 / det;
  return [
    (e * i - f * h) * s, (c * h - b * i) * s, (b * f - c * e) * s,
    (f * g - d * i) * s, (a * i - c * g) * s, (c * d - a * f) * s,
    (d * h - e * g) * s, (b * g - a * h) * s, (a * e - b * d) * s,
  ];
}

function multiply3(a: M3, b: M3): M3 {
  const m: number[] = new Array(9).fill(0);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) m[r * 3 + c] = m[r * 3 + c]! + a[r * 3 + k]! * b[k * 3 + c]!;
  return m;
}

/** Forgets the rotation (a new body). */
export function reset(): void {
  q = [0, 0, 0, 1];
  restCentred = null;
}

export function step(body: Body, dt: number, params: Record<string, number | boolean | string>): void {
  const substeps = Math.max(1, Math.round(Number(params.substeps ?? 4)));
  const alpha = Number(params.stiffness ?? 0.6);
  const beta = Number(params.linear ?? 0.2);
  const h = dt / substeps;
  const { x, v, rest, count } = body;
  if (!restCentred || restCentred.length !== rest.length) {
    // The rest shape about its centre (equal masses), and A_qq = Σ q qᵀ.
    restCentred = Float32Array.from(rest);
    Aqq = new Array(9).fill(0);
    for (let p = 0; p < count; p++) {
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) Aqq[r * 3 + c] = Aqq[r * 3 + c]! + rest[p * 3 + r]! * rest[p * 3 + c]!;
    }
    q = [0, 0, 0, 1];
  }
  const AqqInv = invert3(Aqq);
  for (let s = 0; s < substeps; s++) {
    // Centre of mass now.
    let cx = 0, cy = 0, cz = 0;
    for (let p = 0; p < count; p++) {
      cx += x[p * 3]!;
      cy += x[p * 3 + 1]!;
      cz += x[p * 3 + 2]!;
    }
    cx /= count;
    cy /= count;
    cz /= count;
    // A_pq = Σ (x − c)(x⁰ − c⁰)ᵀ.
    const Apq: number[] = new Array(9).fill(0);
    for (let p = 0; p < count; p++) {
      const px = x[p * 3]! - cx, py = x[p * 3 + 1]! - cy, pz = x[p * 3 + 2]! - cz;
      const qx = restCentred[p * 3]!, qy = restCentred[p * 3 + 1]!, qz = restCentred[p * 3 + 2]!;
      Apq[0] = Apq[0]! + px * qx; Apq[1] = Apq[1]! + px * qy; Apq[2] = Apq[2]! + px * qz;
      Apq[3] = Apq[3]! + py * qx; Apq[4] = Apq[4]! + py * qy; Apq[5] = Apq[5]! + py * qz;
      Apq[6] = Apq[6]! + pz * qx; Apq[7] = Apq[7]! + pz * qy; Apq[8] = Apq[8]! + pz * qz;
    }
    extractRotation(Apq, 6);
    const R = quatToMatrix(q);
    // The best linear map, scaled to keep volume (det 1), blended with R.
    let goal = R;
    if (beta > 0) {
      const A = multiply3(Apq, AqqInv);
      const det = A[0]! * (A[4]! * A[8]! - A[5]! * A[7]!) - A[1]! * (A[3]! * A[8]! - A[5]! * A[6]!) + A[2]! * (A[3]! * A[7]! - A[4]! * A[6]!);
      const norm = det > 1e-6 ? Math.cbrt(det) : 1;
      goal = R.map((r, i) => (1 - beta) * r + beta * (A[i]! / norm));
    }
    for (let p = 0; p < count; p++) {
      const qx = restCentred[p * 3]!, qy = restCentred[p * 3 + 1]!, qz = restCentred[p * 3 + 2]!;
      const g = [
        goal[0]! * qx + goal[1]! * qy + goal[2]! * qz + cx,
        goal[3]! * qx + goal[4]! * qy + goal[5]! * qz + cy,
        goal[6]! * qx + goal[7]! * qy + goal[8]! * qz + cz,
      ];
      for (let c = 0; c < 3; c++) {
        const i = p * 3 + c;
        v[i] = v[i]! + (alpha * (g[c]! - x[i]!)) / h + (c === 1 ? GRAVITY * h : 0);
        x[i] = x[i]! + h * v[i]!;
      }
    }
    body.constrain(h);
  }
}
