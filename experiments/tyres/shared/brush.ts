// The brush model's closed form (Pacejka, Tyre and Vehicle Dynamics, ch. 3):
// a contact patch of length 2a under a parabolic pressure, its tread a row
// of elastic bristles with the same stiffness in every direction. Shared
// because the Magic Formula draws it for comparison; ../brush/model.ts sums
// the bristles one by one and the tests check the two agree.

/**
 * Force magnitude (N) for a slip of length `slip` (|(κ, tan α)|) with slip
 * stiffness `stiffness` (N per unit slip), friction μ and load Fz:
 *
 *     ψ = stiffness · slip / (3 μ Fz)
 *     F = μ Fz (1 − (1 − ψ)³)   while ψ < 1, then μ Fz (the whole patch slides)
 *
 * At small slip F ≈ stiffness · slip; at ψ = 1 the sliding zone reaches the
 * leading edge.
 */
export function brushForce(slip: number, stiffness: number, mu: number, load: number): number {
  if (load <= 0 || mu <= 0) return 0;
  const psi = Math.min(1, (stiffness * Math.abs(slip)) / (3 * mu * load));
  return Math.sign(slip) * mu * load * (1 - (1 - psi) ** 3);
}

/**
 * Self-aligning torque (N m) for a pure slip angle, with half contact length
 * a: μ Fz a ψ (1 − ψ)³. The lateral force acts behind the patch's centre
 * (by a/3 at small slip: the pneumatic trail), so it turns the wheel towards
 * where it is going; the torque fades to nothing once the whole patch slides,
 * which a driver feels as the steering going light at the limit.
 */
export function brushAligningTorque(tanAlpha: number, stiffness: number, mu: number, load: number, halfLength: number): number {
  if (load <= 0 || mu <= 0) return 0;
  const psi = Math.min(1, (stiffness * Math.abs(tanAlpha)) / (3 * mu * load));
  return Math.sign(tanAlpha) * mu * load * halfLength * psi * (1 - psi) ** 3;
}
