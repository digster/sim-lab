// Direct summation: every body pulls on every other, N² pairs a step.
//
//   aᵢ = Σⱼ G mⱼ (xⱼ − xᵢ) / (|xⱼ − xᵢ|² + ε²)^(3/2)
//
// Exact (up to the softening ε), and it conserves momentum to rounding
// error, because each pair is computed once and applied to both bodies
// with opposite signs (Newton's third law, by construction). But the work
// grows as N²: double the stars, four times the time.

import type { Bodies } from "../shared/nbody.ts";

export function accelerate(b: Bodies, eps: number): void {
  const { n, x, y, m, ax, ay } = b;
  ax.fill(0);
  ay.fill(0);
  const e2 = eps * eps;
  for (let i = 0; i < n; i++) {
    const xi = x[i]!;
    const yi = y[i]!;
    const mi = m[i]!;
    let axi = ax[i]!;
    let ayi = ay[i]!;
    for (let j = i + 1; j < n; j++) {
      const dx = x[j]! - xi;
      const dy = y[j]! - yi;
      const r2 = dx * dx + dy * dy + e2;
      const inv = 1 / (r2 * Math.sqrt(r2));
      const mj = m[j]!;
      axi += mj * dx * inv;
      ayi += mj * dy * inv;
      ax[j] = ax[j]! - mi * dx * inv;
      ay[j] = ay[j]! - mi * dy * inv;
    }
    ax[i] = axi;
    ay[i] = ayi;
  }
}
