// Pacejka's Magic Formula: a curve fitted to measurements, not derived.
//
//     F = D sin(C atan(B s − E (B s − atan(B s))))
//
// D is the peak (μ Fz), C sets the shape (above 1, the curve falls after
// its peak, to D sin(Cπ/2) when fully sliding), B stretches it along the
// slip axis (B·C·D is the slope at zero slip, the slip stiffness), and E
// bends the curve near the peak (E < 1 pushes the peak out to larger slip).
// Heavier loads grip a little less per newton (load sensitivity), and
// combined slip uses the slip vector's length, so the force fills a
// friction circle.

import { brushForce } from "../shared/brush.ts";
import { num, type Params, type RigInput, type RigOutput, type TyreModel } from "../shared/rig.ts";
import { magicFormula, peakMu } from "../shared/tyre.ts";

function coefficients(input: RigInput, params: Params): { b: number; c: number; d: number; e: number; mu: number } {
  const mu = peakMu(input.surface, input.load, num(params, "sensitivity", 0.15));
  return { b: num(params, "b", 10), c: num(params, "c", 1.9), d: mu * input.load, e: num(params, "e", 0.97), mu };
}

export function magicForce(input: RigInput, params: Params): RigOutput {
  const { b, c, d, e } = coefficients(input, params);
  const sx = input.kappa;
  const sy = Math.tan(input.alpha);
  const slip = Math.hypot(sx, sy);
  if (slip < 1e-12) return { fx: 0, fy: 0 };
  const f = magicFormula(slip, b, c, d, e);
  return { fx: (f * sx) / slip, fy: (f * sy) / slip };
}

export const model: TyreModel = {
  steady: magicForce,
  // The brush model with the same peak and the same slope at zero slip,
  // to compare shapes.
  reference(input, params) {
    if (params.showBrush !== true) return null;
    const { b, c, d, mu } = coefficients(input, params);
    const s = input.alpha !== 0 ? Math.tan(input.alpha) : input.kappa;
    return { label: "brush model", force: brushForce(s, (b * c * d) / input.load, mu, input.load) };
  },
};
