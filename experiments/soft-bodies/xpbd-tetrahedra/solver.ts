// XPBD with tetrahedra: each tetrahedron keeps its edges' lengths and its
// volume, as compliant constraints (Macklin, Müller and Chentanez, 2016;
// the volume constraint as in Müller's "Ten Minute Physics" soft bodies).
//
// For each tetrahedron with corners x₁…x₄, the volume constraint is
//   C = V − V₀,   V = (x₂ − x₁) · ((x₃ − x₁) × (x₄ − x₁)) / 6,
// with gradients ∇₁C = (x₄ − x₂) × (x₃ − x₂) / 6 and so on round the
// corners. Each projection moves the corners along those gradients by
//   Δλ = −C / (Σ wᵢ |∇ᵢC|² + α/h²).
// Edge constraints C = l − l₀ keep the shape; volume constraints keep it
// from being crushed flat or turned inside out: squeeze the jelly and it
// bulges sideways instead. Small steps, one pass each.

import type { Body } from "../shared/body.ts";
import { GRAVITY } from "../shared/body.ts";

let start = new Float32Array(0);

export function step(body: Body, dt: number, params: Record<string, number | boolean | string>): void {
  const substeps = Math.max(1, Math.round(Number(params.substeps ?? 20)));
  const edgeK = Number(params.stiffness ?? 500);
  // Volume compliance, in units of 10⁻⁹ m³/(N·m): 0 keeps every
  // tetrahedron's volume exactly. (It has to be tiny: a tetrahedron's
  // volume gradient is small, |∇C|² ≈ 10⁻⁵ m⁴ here, and the compliance
  // competes with Σ w|∇C|². A first default of 10⁻⁵ made the volume
  // constraint about 0.4% effective, and the cube crushed flat.)
  const volumeAlpha = Number(params.softness ?? 0) * 1e-9;
  const h = dt / substeps;
  const edgeTilde = (edgeK > 0 ? 1 / edgeK : 1e9) / (h * h);
  const volumeTilde = volumeAlpha / (h * h);
  if (start.length !== body.x.length) start = new Float32Array(body.x.length);
  const { x, v, invMass, edges, restLength, tets, restVolume } = body;
  const order = [
    [1, 3, 2],
    [0, 2, 3],
    [0, 3, 1],
    [0, 1, 2],
  ];
  const grad = new Float64Array(12);
  for (let s = 0; s < substeps; s++) {
    for (let i = 0; i < x.length; i++) {
      start[i] = x[i]!;
      if (i % 3 === 1) v[i] = v[i]! + GRAVITY * h;
      x[i] = x[i]! + h * v[i]!;
    }
    // Edges.
    for (let e = 0; e < restLength.length; e++) {
      const pa = edges[e * 2]!;
      const pb = edges[e * 2 + 1]!;
      const wa = invMass[pa]!, wb = invMass[pb]!;
      const a = pa * 3, b = pb * 3;
      const dx = x[a]! - x[b]!, dy = x[a + 1]! - x[b + 1]!, dz = x[a + 2]! - x[b + 2]!;
      const l = Math.hypot(dx, dy, dz) || 1e-9;
      const dLambda = -(l - restLength[e]!) / (wa + wb + edgeTilde);
      x[a] = x[a]! + (wa * dLambda * dx) / l;
      x[a + 1] = x[a + 1]! + (wa * dLambda * dy) / l;
      x[a + 2] = x[a + 2]! + (wa * dLambda * dz) / l;
      x[b] = x[b]! - (wb * dLambda * dx) / l;
      x[b + 1] = x[b + 1]! - (wb * dLambda * dy) / l;
      x[b + 2] = x[b + 2]! - (wb * dLambda * dz) / l;
    }
    // Volumes.
    for (let t = 0; t < restVolume.length; t++) {
      let denominator = 0;
      for (let c = 0; c < 4; c++) {
        const [i0, i1, i2] = order[c] as [number, number, number];
        const p1 = tets[t * 4 + i0]! * 3, p2 = tets[t * 4 + i1]! * 3, p3 = tets[t * 4 + i2]! * 3;
        const ux = x[p2]! - x[p1]!, uy = x[p2 + 1]! - x[p1 + 1]!, uz = x[p2 + 2]! - x[p1 + 2]!;
        const wx = x[p3]! - x[p1]!, wy = x[p3 + 1]! - x[p1 + 1]!, wz = x[p3 + 2]! - x[p1 + 2]!;
        // ∇ for corner c: (x_{i1} − x_{i0}) × (x_{i2} − x_{i0}) / 6.
        grad[c * 3] = (uy * wz - uz * wy) / 6;
        grad[c * 3 + 1] = (uz * wx - ux * wz) / 6;
        grad[c * 3 + 2] = (ux * wy - uy * wx) / 6;
        const w = invMass[tets[t * 4 + c]!]!;
        denominator += w * (grad[c * 3]! ** 2 + grad[c * 3 + 1]! ** 2 + grad[c * 3 + 2]! ** 2);
      }
      const C = body.tetVolume(t) - restVolume[t]!;
      const dLambda = -C / (denominator + volumeTilde);
      for (let c = 0; c < 4; c++) {
        const p = tets[t * 4 + c]!;
        const w = invMass[p]!;
        x[p * 3] = x[p * 3]! + w * dLambda * grad[c * 3]!;
        x[p * 3 + 1] = x[p * 3 + 1]! + w * dLambda * grad[c * 3 + 1]!;
        x[p * 3 + 2] = x[p * 3 + 2]! + w * dLambda * grad[c * 3 + 2]!;
      }
    }
    for (let i = 0; i < x.length; i++) v[i] = (x[i]! - start[i]!) / h;
    body.constrain(h);
  }
}
