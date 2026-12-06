// Implicit Euler (Baraff and Witkin, "Large Steps in Cloth Simulation",
// 1998): springs as forces, like Explicit Springs, but stepped backwards.
//
// Explicit Euler uses the forces at the start of the step; implicit Euler
// uses the forces at the end, which is what lets it take large steps with
// stiff springs. Linearising the forces around the start (f(x + Δx) ≈
// f + K Δx, K the stiffness matrix ∂f/∂x) gives a linear system for the
// change in velocity:
//   (M − h² K) Δv = h (f + h K v).
// The matrix is symmetric and (with the trick below) positive definite, so
// conjugate gradients solves it, using only products K·v computed spring
// by spring (no matrix is stored). For each spring, with direction d̂,
// length l and rest length l₀,
//   K_spring = −k [ d̂d̂ᵀ + max(1 − l₀/l, 0) (I − d̂d̂ᵀ) ],
// the max(…, 0) dropping the term that is indefinite under compression
// (Choi and Ko, 2002). Pinned particles are held by zeroing their rows.
// Stable at any stiffness; the price is a linear solve each step and a
// cloth that loses energy (implicit Euler damps).

import { BEND, type Cloth } from "../shared/cloth.ts";

let f = new Float32Array(0);
let accel = new Float32Array(0);
let normals = new Float32Array(0);
let rhs = new Float64Array(0);
let dv = new Float64Array(0);
let r = new Float64Array(0);
let d = new Float64Array(0);
let q = new Float64Array(0);
let tmp = new Float64Array(0);

/** out = K · u for the cloth's springs (out is ∂f/∂x applied to u). */
function stiffnessTimes(cloth: Cloth, k: number, u: Float64Array, out: Float64Array): void {
  out.fill(0);
  const { x, springA, springB, rest, kind } = cloth;
  for (let e = 0; e < cloth.springs; e++) {
    const a = springA[e]! * 3;
    const b = springB[e]! * 3;
    const dx = x[b]! - x[a]!;
    const dy = x[b + 1]! - x[a + 1]!;
    const dz = x[b + 2]! - x[a + 2]!;
    const l = Math.hypot(dx, dy, dz) || 1e-9;
    const nx = dx / l;
    const ny = dy / l;
    const nz = dz / l;
    const ke = kind[e] === BEND ? k * 0.1 : k;
    const geo = Math.max(1 - rest[e]! / l, 0);
    // Relative motion of b against a.
    const ux = u[b]! - u[a]!;
    const uy = u[b + 1]! - u[a + 1]!;
    const uz = u[b + 2]! - u[a + 2]!;
    const along = ux * nx + uy * ny + uz * nz;
    // −ke [ d̂ (d̂·u) + geo (u − d̂ (d̂·u)) ], the force on b.
    const fx = -ke * (nx * along + geo * (ux - nx * along));
    const fy = -ke * (ny * along + geo * (uy - ny * along));
    const fz = -ke * (nz * along + geo * (uz - nz * along));
    out[b] = out[b]! + fx;
    out[b + 1] = out[b + 1]! + fy;
    out[b + 2] = out[b + 2]! + fz;
    out[a] = out[a]! - fx;
    out[a + 1] = out[a + 1]! - fy;
    out[a + 2] = out[a + 2]! - fz;
  }
}

export function step(cloth: Cloth, dt: number, params: Record<string, number | boolean | string>): void {
  const k = Number(params.stiffness ?? 5000);
  const iterations = Math.max(1, Math.round(Number(params.cg ?? 30)));
  const substeps = Math.max(1, Math.round(Number(params.substeps ?? 1)));
  const h = dt / substeps;
  const n3 = cloth.x.length;
  if (f.length !== n3) {
    f = new Float32Array(n3);
    accel = new Float32Array(n3);
    normals = new Float32Array(n3);
    rhs = new Float64Array(n3);
    dv = new Float64Array(n3);
    r = new Float64Array(n3);
    d = new Float64Array(n3);
    q = new Float64Array(n3);
    tmp = new Float64Array(n3);
  }
  const { x, v, invMass, springA, springB, rest, kind } = cloth;
  const m = cloth.mass;
  const free = (i: number): boolean => invMass[(i / 3) | 0]! !== 0;
  // A = M − h²K, applied to u (pinned rows held at zero).
  const apply = (u: Float64Array, out: Float64Array): void => {
    stiffnessTimes(cloth, k, u, tmp);
    for (let i = 0; i < n3; i++) out[i] = free(i) ? m * u[i]! - h * h * tmp[i]! : 0;
  };
  for (let s = 0; s < substeps; s++) {
    // Forces now: springs, gravity, wind.
    cloth.normals(normals);
    cloth.externalAcceleration(accel, normals);
    f.fill(0);
    for (let e = 0; e < cloth.springs; e++) {
      const a = springA[e]! * 3;
      const b = springB[e]! * 3;
      const dx = x[b]! - x[a]!;
      const dy = x[b + 1]! - x[a + 1]!;
      const dz = x[b + 2]! - x[a + 2]!;
      const l = Math.hypot(dx, dy, dz) || 1e-9;
      const ke = kind[e] === BEND ? k * 0.1 : k;
      const pull = (ke * (l - rest[e]!)) / l;
      f[a] = f[a]! + pull * dx;
      f[a + 1] = f[a + 1]! + pull * dy;
      f[a + 2] = f[a + 2]! + pull * dz;
      f[b] = f[b]! - pull * dx;
      f[b + 1] = f[b + 1]! - pull * dy;
      f[b + 2] = f[b + 2]! - pull * dz;
    }
    // rhs = h (f + m·a + h K v).
    const vv = Float64Array.from(v);
    stiffnessTimes(cloth, k, vv, tmp);
    for (let i = 0; i < n3; i++) rhs[i] = free(i) ? h * (f[i]! + m * accel[i]! + h * tmp[i]!) : 0;
    // Conjugate gradients from Δv = 0.
    dv.fill(0);
    r.set(rhs);
    d.set(r);
    let rr = 0;
    for (let i = 0; i < n3; i++) rr += r[i]! * r[i]!;
    const tolerance = rr * 1e-10;
    for (let it = 0; it < iterations && rr > tolerance; it++) {
      apply(d, q);
      let dq = 0;
      for (let i = 0; i < n3; i++) dq += d[i]! * q[i]!;
      if (dq <= 0) break;
      const alpha = rr / dq;
      let rrNew = 0;
      for (let i = 0; i < n3; i++) {
        dv[i] = dv[i]! + alpha * d[i]!;
        r[i] = r[i]! - alpha * q[i]!;
        rrNew += r[i]! * r[i]!;
      }
      const beta = rrNew / rr;
      for (let i = 0; i < n3; i++) d[i] = r[i]! + beta * d[i]!;
      rr = rrNew;
    }
    for (let i = 0; i < n3; i++) {
      if (!free(i)) continue;
      v[i] = v[i]! + dv[i]!;
      x[i] = x[i]! + h * v[i]!;
    }
    cloth.collide();
  }
}
