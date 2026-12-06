// The tyre the Cars experiments share: road surfaces, Pacejka's Magic
// Formula, combined slip, and the slip lag (relaxation) that lets a car roll
// to a stop and stay there.
//
// An experiment can only list files from its own shared/ folder, so other
// Cars experiments keep a copy of this file; their tests check that the copy
// is identical to this one (experiments/tyres/shared/tyre.ts), so a fix here
// must be copied there too.
//
// Conventions (ISO, as in Pacejka's book): x forward, y to the left.
// Longitudinal slip κ = (ωR − vx) / |vx|: positive when the wheel turns
// faster than it travels (driving), −1 when locked. Slip angle α with
// tan α = −vy / |vx|: positive when the tread slides to the right, which
// makes a force to the left. A positive slip gives a positive force.

/** Pacejka's Magic Formula, y = D sin(C atan(Bx − E(Bx − atan Bx))). */
export function magicFormula(x: number, b: number, c: number, d: number, e: number): number {
  const bx = b * x;
  return d * Math.sin(c * Math.atan(bx - e * (bx - Math.atan(bx))));
}

/** A road surface: its peak friction and the shape of its force curve. */
export interface Surface {
  readonly name: string;
  /** Peak friction coefficient at the nominal load (the Magic Formula's D / Fz). */
  readonly mu: number;
  /** Stiffness, shape and curvature factors of the Magic Formula. */
  readonly b: number;
  readonly c: number;
  readonly e: number;
}

/** Typical Magic Formula coefficients for four surfaces (the table in
 * MathWorks' Tire-Road Interaction (Magic Formula) block), used for both
 * directions: slip ratio, and the tangent of the slip angle. */
export const SURFACES: readonly Surface[] = [
  { name: "Dry", mu: 1.0, b: 10, c: 1.9, e: 0.97 },
  { name: "Wet", mu: 0.82, b: 12, c: 2.3, e: 1 },
  { name: "Snow", mu: 0.3, b: 5, c: 2, e: 1 },
  { name: "Ice", mu: 0.1, b: 4, c: 2, e: 1 },
];

/** The surface of that name (a choice parameter's text), dry if unknown. */
export function surface(name: unknown): Surface {
  return SURFACES.find((s) => s.name === name) ?? SURFACES[0]!;
}

/** The reference tyre: a 205/55 R16 on a family car, rounded. */
export const TYRE = {
  /** Rolling radius (m). */
  radius: 0.31,
  /** The load the surfaces' μ is quoted at (N). */
  nominalLoad: 4000,
  /** Peak μ falls by this fraction for each nominal load added (load sensitivity). */
  loadSensitivity: 0.15,
  /** Rolling distance over which slip builds up (m): the relaxation length. */
  relaxation: 0.3,
  /** Spin inertia of the wheel and tyre (kg m²). */
  inertia: 1.2,
  /** Below this speed (m/s) the slip lag is damped like a spring at rest. */
  lowSpeed: 3,
};

/** Peak friction coefficient at a load: heavier loads grip a little less per newton. */
export function peakMu(s: Surface, load: number, sensitivity = TYRE.loadSensitivity): number {
  return s.mu * Math.max(0.5, 1 - sensitivity * (load / TYRE.nominalLoad - 1));
}

const peaks = new WeakMap<Surface, number>();

/** The slip at which the surface's curve peaks (the Magic Formula's argument). */
export function peakSlip(s: Surface): number {
  const known = peaks.get(s);
  if (known !== undefined) return known;
  // Bisection on the formula's inner angle reaching π/2 (C > 1 for every surface).
  let lo = 0;
  let hi = 2;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    const bx = s.b * mid;
    if (s.c * Math.atan(bx - s.e * (bx - Math.atan(bx))) < Math.PI / 2) lo = mid;
    else hi = mid;
  }
  const peak = (lo + hi) / 2;
  peaks.set(s, peak);
  return peak;
}

/**
 * Combined-slip force (N) for a longitudinal slip sx and a lateral slip sy
 * (κ and tan α): the Magic Formula of the slip vector's length, pointing
 * along the slip. The same curve in every direction, so the forces fill a
 * friction circle. `grip` scales the friction (1 for the surface as given).
 */
export function tyreForce(s: Surface, load: number, sx: number, sy: number, grip = 1): [number, number] {
  const slip = Math.hypot(sx, sy);
  if (slip < 1e-12 || load <= 0) return [0, 0];
  const f = magicFormula(slip, s.b, s.c, peakMu(s, load) * load * grip, s.e);
  return [(f * sx) / slip, (f * sy) / slip];
}

/**
 * One tyre's slips with a lag. The slip formulas divide by the speed, so
 * they are undefined at rest and stiff near it. Instead the tread's
 * deflection is a state (u = deflection / relaxation length, which is the
 * slip once it has settled):
 *
 *     L du/dt = w − |vx| u,    w = (ωR − vx, −vy), the tread's sliding velocity
 *
 * At speed, u follows the slip after about L of rolling; at rest it is a
 * spring (the tread twisted by the sliding so far), damped critically below
 * `TYRE.lowSpeed`, so a car can stop and stay stopped (as in Bernard and
 * Clover, 1995, and the LuGre model's bristles).
 */
export class TyreSlip {
  /** Lagged longitudinal and lateral slips. */
  sx = 0;
  sy = 0;

  reset(): void {
    this.sx = 0;
    this.sy = 0;
  }

  /** Lets a share of the twist go (a parked car settling on its springs). */
  relax(share: number): void {
    const k = Math.max(0, 1 - share);
    this.sx *= k;
    this.sy *= k;
  }

  /**
   * Advances the slips by dt for the wheel's velocity over the ground
   * (vx, vy, in the wheel's frame) and its rim speed ωR; returns the force
   * [fx, fy] in N, in the wheel's frame.
   */
  update(dt: number, vx: number, vy: number, rimSpeed: number, s: Surface, load: number, grip = 1): [number, number] {
    if (load <= 0) {
      this.reset();
      return [0, 0];
    }
    const length = TYRE.relaxation;
    const wx = rimSpeed - vx;
    const wy = -vy;
    const speed = Math.abs(vx);
    const a = speed / length;
    // Exact for constant inputs: u → w/|vx| at rate |vx|/L.
    const phi = a * dt > 1e-6 ? (1 - Math.exp(-a * dt)) / a : dt;
    const dux = (wx / length - a * this.sx) * phi;
    const duy = (wy / length - a * this.sy) * phi;
    this.sx += dux;
    this.sy += duy;
    // Near rest the tread cannot twist further than the slip of peak grip:
    // beyond that it slides (otherwise the twist built up while sliding
    // would spring back once the sliding stops).
    const rest = Math.max(0, 1 - speed / TYRE.lowSpeed);
    const limit = peakSlip(s) / Math.max(1e-3, rest);
    const slip = Math.hypot(this.sx, this.sy);
    if (slip > limit) {
      this.sx *= limit / slip;
      this.sy *= limit / slip;
    }
    const [fx, fy] = tyreForce(s, load, this.sx, this.sy, grip);
    if (rest <= 0) return [fx, fy];
    // Damping of the twisted tread at rest: critical for a quarter of the
    // car on this tyre's spring (stiffness BCD·μ·Fz / L). The total never
    // exceeds friction: a wheel spinning up from rest changes its slip fast,
    // and the damper alone would push past what the road can give.
    const mu = peakMu(s, load) * grip;
    const damping = 2 * load * Math.sqrt((s.b * s.c * mu * length) / 9.81) * rest;
    const gx = fx + (damping * dux) / dt;
    const gy = fy + (damping * duy) / dt;
    const total = Math.hypot(gx, gy);
    const most = mu * load;
    return total > most ? [(gx * most) / total, (gy * most) / total] : [gx, gy];
  }
}
