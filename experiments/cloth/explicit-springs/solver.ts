// Explicit springs: Hooke's law and Newton's second law, stepped forward
// (symplectic Euler: velocity first, then position with the new velocity).
//
// Each spring pulls its ends together with force k (l − l₀) along the
// spring, plus damping c times their relative speed along it. Every
// particle sums its forces, adds gravity and wind, and steps:
//   v ← v + dt · F / m,   x ← x + dt · v.
// Simple, and the only method here that is exactly Newtonian, but only
// stable for small steps: a spring of stiffness k on mass m oscillates at
// ω = √(k/m), and symplectic Euler blows up once ω·dt > 2. A cloth particle
// sits on many springs, so its fastest mode is faster still: with stiff
// springs and light particles, the step must be tiny (many substeps), or
// the cloth explodes.

import { BEND, type Cloth } from "../shared/cloth.ts";

let force = new Float32Array(0);
let accel = new Float32Array(0);
let normals = new Float32Array(0);

export function step(cloth: Cloth, dt: number, params: Record<string, number | boolean | string>): void {
  const substeps = Math.max(1, Math.round(Number(params.substeps ?? 40)));
  const k = Number(params.stiffness ?? 2000);
  const damping = Number(params.damping ?? 0.5);
  const h = dt / substeps;
  if (force.length !== cloth.x.length) {
    force = new Float32Array(cloth.x.length);
    accel = new Float32Array(cloth.x.length);
    normals = new Float32Array(cloth.x.length);
  }
  const { x, v, invMass, springA, springB, rest, kind } = cloth;
  for (let s = 0; s < substeps; s++) {
    cloth.normals(normals);
    cloth.externalAcceleration(accel, normals);
    force.fill(0);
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
      // Bending springs are a tenth as stiff: cloth folds easily.
      const ke = kind[e] === BEND ? k * 0.1 : k;
      const relative = (v[b]! - v[a]!) * nx + (v[b + 1]! - v[a + 1]!) * ny + (v[b + 2]! - v[a + 2]!) * nz;
      const f = ke * (l - rest[e]!) + damping * relative;
      force[a] = force[a]! + f * nx;
      force[a + 1] = force[a + 1]! + f * ny;
      force[a + 2] = force[a + 2]! + f * nz;
      force[b] = force[b]! - f * nx;
      force[b + 1] = force[b + 1]! - f * ny;
      force[b + 2] = force[b + 2]! - f * nz;
    }
    for (let p = 0; p < cloth.count; p++) {
      const w = invMass[p]!;
      if (w === 0) continue;
      for (let c = 0; c < 3; c++) {
        const i = p * 3 + c;
        v[i] = v[i]! + h * (force[i]! * w + accel[i]!);
        x[i] = x[i]! + h * v[i]!;
      }
    }
    cloth.collide();
  }
}
