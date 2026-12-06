// Mass-spring lattice: every edge of the tetrahedra is a damped spring, and
// the particles are stepped forward with symplectic Euler, as in Cloth's
// Explicit Springs.
//
// A lattice of springs holds a shape only through its diagonals: nothing
// in it resists a change of volume directly, so a hard enough squash can
// flatten cells, push particles through each other and turn tetrahedra
// inside out, and the body may not recover. It is the oldest soft-body
// method (Terzopoulos et al., 1987, for deformable models), and needs small
// steps when the springs are stiff.

import type { Body } from "../shared/body.ts";
import { GRAVITY } from "../shared/body.ts";

let force = new Float32Array(0);

export function step(body: Body, dt: number, params: Record<string, number | boolean | string>): void {
  const substeps = Math.max(1, Math.round(Number(params.substeps ?? 30)));
  const k = Number(params.stiffness ?? 400);
  const damping = Number(params.damping ?? 0.05);
  const h = dt / substeps;
  if (force.length !== body.x.length) force = new Float32Array(body.x.length);
  const { x, v, edges, restLength, invMass } = body;
  for (let s = 0; s < substeps; s++) {
    force.fill(0);
    for (let e = 0; e < restLength.length; e++) {
      const a = edges[e * 2]! * 3;
      const b = edges[e * 2 + 1]! * 3;
      const dx = x[b]! - x[a]!;
      const dy = x[b + 1]! - x[a + 1]!;
      const dz = x[b + 2]! - x[a + 2]!;
      const l = Math.hypot(dx, dy, dz) || 1e-9;
      const nx = dx / l;
      const ny = dy / l;
      const nz = dz / l;
      const relative = (v[b]! - v[a]!) * nx + (v[b + 1]! - v[a + 1]!) * ny + (v[b + 2]! - v[a + 2]!) * nz;
      const f = k * (l - restLength[e]!) + damping * relative;
      force[a] = force[a]! + f * nx;
      force[a + 1] = force[a + 1]! + f * ny;
      force[a + 2] = force[a + 2]! + f * nz;
      force[b] = force[b]! - f * nx;
      force[b + 1] = force[b + 1]! - f * ny;
      force[b + 2] = force[b + 2]! - f * nz;
    }
    for (let p = 0; p < body.count; p++) {
      const w = invMass[p]!;
      for (let c = 0; c < 3; c++) {
        const i = p * 3 + c;
        v[i] = v[i]! + h * (force[i]! * w + (c === 1 ? GRAVITY : 0));
        x[i] = x[i]! + h * v[i]!;
      }
    }
    body.constrain(h);
  }
}
