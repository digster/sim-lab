// XPBD, extended position-based dynamics (Macklin, Müller and Chentanez,
// 2016), with small steps (Macklin et al., 2019).
//
// Position-based dynamics (Müller et al., 2007) projects constraints as
// Verlet relaxation does, and has the same flaw: stiffness depends on the
// iteration count and time step. XPBD fixes it by giving each constraint a
// compliance α (the inverse of stiffness, in m/N) and a Lagrange multiplier
// λ (the force it has applied so far this step). For a spring with
// C = l − l₀, each projection
//   Δλ = (−C − α̃ λ) / (w₁ + w₂ + α̃),   α̃ = α / h²,
//   x₁ += w₁ Δλ ∇C₁,  x₂ += w₂ Δλ ∇C₂,   λ += Δλ,
// moves the ends exactly as an implicit spring of stiffness 1/α would, so
// the same α gives the same cloth whatever the step. α = 0 is inextensible.
// Small steps: instead of many iterations per frame, many substeps with a
// single iteration each, which converges far better for the same work.

import { BEND, type Cloth } from "../shared/cloth.ts";

let accel = new Float32Array(0);
let normals = new Float32Array(0);
let start = new Float32Array(0);

export function step(cloth: Cloth, dt: number, params: Record<string, number | boolean | string>): void {
  const substeps = Math.max(1, Math.round(Number(params.substeps ?? 15)));
  // Compliance from the stiffness slider: α = 1 / k.
  const k = Number(params.stiffness ?? 1e5);
  const alpha = k > 0 ? 1 / k : 1e9;
  const h = dt / substeps;
  if (accel.length !== cloth.x.length) {
    accel = new Float32Array(cloth.x.length);
    normals = new Float32Array(cloth.x.length);
    start = new Float32Array(cloth.x.length);
  }
  const { x, v, invMass, springA, springB, rest, kind } = cloth;
  for (let s = 0; s < substeps; s++) {
    cloth.normals(normals);
    cloth.externalAcceleration(accel, normals);
    // Predict.
    for (let p = 0; p < cloth.count; p++) {
      for (let c = 0; c < 3; c++) {
        const i = p * 3 + c;
        start[i] = x[i]!;
        if (invMass[p] === 0) continue;
        v[i] = v[i]! + h * accel[i]!;
        x[i] = x[i]! + h * v[i]!;
      }
    }
    // Project every spring once (λ starts at 0 each substep).
    for (let e = 0; e < cloth.springs; e++) {
      const pa = springA[e]!;
      const pb = springB[e]!;
      const wa = invMass[pa]!;
      const wb = invMass[pb]!;
      if (wa + wb === 0) continue;
      const a = pa * 3;
      const b = pb * 3;
      const dx = x[a]! - x[b]!;
      const dy = x[a + 1]! - x[b + 1]!;
      const dz = x[a + 2]! - x[b + 2]!;
      const l = Math.hypot(dx, dy, dz) || 1e-9;
      const C = l - rest[e]!;
      const tilde = (kind[e] === BEND ? alpha * 10 : alpha) / (h * h);
      const dLambda = -C / (wa + wb + tilde);
      const gx = dx / l;
      const gy = dy / l;
      const gz = dz / l;
      x[a] = x[a]! + wa * dLambda * gx;
      x[a + 1] = x[a + 1]! + wa * dLambda * gy;
      x[a + 2] = x[a + 2]! + wa * dLambda * gz;
      x[b] = x[b]! - wb * dLambda * gx;
      x[b + 1] = x[b + 1]! - wb * dLambda * gy;
      x[b + 2] = x[b + 2]! - wb * dLambda * gz;
    }
    // Velocity from the corrected motion.
    for (let i = 0; i < x.length; i++) v[i] = (x[i]! - start[i]!) / h;
    cloth.collide();
  }
}
