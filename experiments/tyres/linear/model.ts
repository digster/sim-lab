// The linear tyre: force proportional to slip, until friction caps it.
//
//     F = k · Fz · s,  at most μ Fz
//
// with s the slip vector (κ, tan α) and k the slip stiffness per newton of
// load. What the simplest car models assume (the linear bicycle model of
// Vehicle Handling): right for small slips, and silent about everything
// near the limit, where the force in reality rounds over and then falls.

import { num, type Params, type RigInput, type RigOutput, type TyreModel } from "../shared/rig.ts";

export function linearForce(input: RigInput, params: Params): RigOutput {
  const k = num(params, "stiffness", 19);
  const sx = input.kappa;
  const sy = Math.tan(input.alpha);
  const slip = Math.hypot(sx, sy);
  const cap = input.surface.mu * input.load;
  const raw = k * input.load * slip;
  const f = Math.min(raw, cap);
  if (slip < 1e-12) return { fx: 0, fy: 0, sliding: 0 };
  // All or nothing: below the cap nothing slides, at the cap everything does.
  return { fx: (f * sx) / slip, fy: (f * sy) / slip, sliding: raw >= cap ? 1 : 0 };
}

export const model: TyreModel = {
  steady: linearForce,
};
