// Verlet integration with constraint relaxation (Jakobsen, "Advanced
// Character Physics", 2001), the method of Hitman's ragdolls and countless
// cloth demos.
//
// Each step: move every particle by its last step's motion plus gravity,
//   x_new = x + (x − x_prev)·(1 − drag) + a·dt²,
// with no velocity stored at all; then, a few times over, go through the
// springs and move each pair of ends straight back towards their rest
// length (each by half the error, scaled by `stiffness`). The springs are
// treated as constraints to satisfy, not forces, so stiff cloth costs
// nothing in stability: it can never explode. But how stiff it ends up
// depends on the number of iterations and the time step, not on a physical
// constant: fewer iterations, stretchier cloth.

import { BEND, type Cloth } from "../shared/cloth.ts";

let accel = new Float32Array(0);
let normals = new Float32Array(0);

export function step(cloth: Cloth, dt: number, params: Record<string, number | boolean | string>): void {
  const iterations = Math.max(1, Math.round(Number(params.iterations ?? 10)));
  const stiffness = Number(params.relax ?? 1);
  const drag = Number(params.drag ?? 0.01);
  if (accel.length !== cloth.x.length) {
    accel = new Float32Array(cloth.x.length);
    normals = new Float32Array(cloth.x.length);
  }
  const { x, v, prev, invMass, springA, springB, rest, kind } = cloth;
  cloth.normals(normals);
  cloth.externalAcceleration(accel, normals);
  for (let p = 0; p < cloth.count; p++) {
    if (invMass[p] === 0) continue;
    for (let c = 0; c < 3; c++) {
      const i = p * 3 + c;
      const now = x[i]!;
      x[i] = now + (now - prev[i]!) * (1 - drag) + accel[i]! * dt * dt;
      prev[i] = now;
    }
  }
  for (let it = 0; it < iterations; it++) {
    for (let e = 0; e < cloth.springs; e++) {
      const pa = springA[e]!;
      const pb = springB[e]!;
      const wa = invMass[pa]!;
      const wb = invMass[pb]!;
      if (wa + wb === 0) continue;
      const a = pa * 3;
      const b = pb * 3;
      const dx = x[b]! - x[a]!;
      const dy = x[b + 1]! - x[a + 1]!;
      const dz = x[b + 2]! - x[a + 2]!;
      const l = Math.hypot(dx, dy, dz) || 1e-9;
      const k = kind[e] === BEND ? stiffness * 0.1 : stiffness;
      // Move each end by its share (by inverse mass) of the error.
      const corr = (k * (l - rest[e]!)) / (l * (wa + wb));
      x[a] = x[a]! + dx * corr * wa;
      x[a + 1] = x[a + 1]! + dy * corr * wa;
      x[a + 2] = x[a + 2]! + dz * corr * wa;
      x[b] = x[b]! - dx * corr * wb;
      x[b + 1] = x[b + 1]! - dy * corr * wb;
      x[b + 2] = x[b + 2]! - dz * corr * wb;
    }
  }
  // Velocities (for collisions and wind): what the particles moved.
  for (let i = 0; i < x.length; i++) v[i] = (x[i]! - prev[i]!) / dt;
  cloth.collide();
  // Collisions moved particles: make the next step's motion follow.
  for (let i = 0; i < x.length; i++) prev[i] = x[i]! - v[i]! * dt;
}
