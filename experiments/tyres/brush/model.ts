// The brush model: the tread as a row of elastic bristles along the contact
// patch, summed one by one (the closed form is ../shared/brush.ts).
//
// A bristle enters the patch at the leading edge undeflected. While it
// grips, its tip stays where it touched the road while its root travels with
// the wheel, so its deflection grows with the distance from the leading
// edge: (a − x) · s for slip s. It can only grip while its force is within
// friction times the pressure on it, here parabolic, q(x) = 3Fz/(4a) ·
// (1 − x²/a²), highest in the middle and zero at both edges. Where the
// growing deflection meets that limit, bristles start to slide, and every
// bristle behind them slides too. The more slip, the further forward the
// sliding zone reaches, until (at ψ = 1 in the closed form) the whole patch
// slides and the force is μ Fz.
//
// Because the rear bristles carry the most force, the lateral force acts
// behind the patch's centre, which turns the wheel back towards where it is
// going: the self-aligning torque. As the sliding zone spreads forward from
// the rear, that lever arm shrinks, and the torque falls while the force is
// still rising: the steering goes light before the tyre lets go.

import { num, type Bristle, type Params, type RigInput, type RigOutput, type TyreModel } from "../shared/rig.ts";

/** Bristles summed for the force (a fine row; the drawing shows a few of them). */
export const COUNT = 400;
const DRAWN = 28;

/** The brush model's force, torque and tread for a slip, summed over `count` bristles. */
export function brushTread(input: RigInput, params: Params, count = COUNT): RigOutput {
  const k = num(params, "stiffness", 19);
  const a = num(params, "patch", 14) / 200; // contact length in cm → half length in m
  const fz = input.load;
  const mu = input.surface.mu;
  const sx = input.kappa;
  const sy = Math.tan(input.alpha);
  const slip = Math.hypot(sx, sy);
  // Bristle stiffness per metre of patch, so the slip stiffness (2 c a²) is k · Fz.
  const c = (k * fz) / (2 * a * a);
  const ux = slip > 0 ? sx / slip : 0;
  const uy = slip > 0 ? sy / slip : 0;
  const dxPatch = (2 * a) / count;
  let fx = 0;
  let fy = 0;
  let mz = 0;
  let sliding = 0;
  const bristles: Bristle[] = [];
  const every = Math.max(1, Math.round(count / DRAWN));
  // The parabola's shape summed over the bristles, so the pressures add up
  // to the load exactly (the plain midpoint sum is a little over).
  let shape = 0;
  for (let i = 0; i < count; i++) {
    const x = a - (i + 0.5) * dxPatch;
    shape += 1 - (x * x) / (a * a);
  }
  for (let i = 0; i < count; i++) {
    // From the leading edge (x = a) back to the trailing edge (x = −a).
    const x = a - (i + 0.5) * dxPatch;
    const grip = (a - x) * slip;
    const pressure = (fz * (1 - (x * x) / (a * a))) / (shape * dxPatch);
    const limit = (mu * pressure) / c;
    const slides = grip > limit;
    const d = slides ? limit : grip;
    const f = c * d * dxPatch;
    fx += f * ux;
    fy += f * uy;
    // The lateral force behind the centre (x < 0) turns the wheel back: a
    // positive aligning torque for a positive slip angle.
    mz -= x * f * uy;
    if (slides) sliding++;
    if (i % every === every >> 1) bristles.push({ x, dx: d * ux, dy: d * uy, sliding: slides });
  }
  return { fx, fy, mz, bristles, halfLength: a, sliding: sliding / count };
}

export const model: TyreModel = {
  steady: (input, params) => brushTread(input, params),
};
