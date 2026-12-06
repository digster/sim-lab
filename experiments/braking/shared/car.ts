// The reference car the Cars experiments share: a rear-wheel-drive family
// saloon in SI units, rounded. Other Cars experiments keep a copy of this
// file (an experiment can only list its own shared files); their tests check
// that the copy is identical to experiments/handling/shared/car.ts.
//
// Body axes: x forward, y to the left, yaw positive turning left. World
// axes: X east, Y north, heading measured anticlockwise from east.

import { type Surface, SURFACES } from "./tyre.ts";

export const G = 9.81;

export const CAR = {
  /** Mass (kg) and yaw moment of inertia (kg m²). */
  mass: 1400,
  yawInertia: 2200,
  /** Wheelbase (m) and the centre of gravity's distance behind the front axle (a) and ahead of the rear (b). */
  wheelbase: 2.6,
  a: 1.25,
  b: 1.35,
  /** Track width (m) and the centre of gravity's height (m). */
  track: 1.55,
  cgHeight: 0.55,
  /** Body size for drawing (m). */
  length: 4.6,
  width: 1.8,
  /** Each axle's tyre stiffness as a factor on the tyre's B (the slope, not
   * the peak). Softer fronts make the car understeer gently, as most road
   * cars are set up to (compliance in the steering does the same). */
  frontStiffness: 0.7,
  rearStiffness: 1.0,
  /** The rear tyres' grip as a factor on the road's (wider rear tyres, as
   * rear-drive saloons have): the rear lets go after the front, so the car
   * understeers at the limit, with a margin for braking into a corner. */
  rearGrip: 1.1,
  /** The front axle's share of the roll stiffness (anti-roll bars). */
  rollFront: 0.6,
  /** Steering: lock (rad) and the fastest the wheels turn (rad/s). */
  maxSteer: (35 * Math.PI) / 180,
  steerRate: 0.8,
  /** Drive at the wheels: torque (N m) and power (W) limits, and engine
   * braking (N m) with the throttle shut (about third gear's). */
  driveTorque: 2600,
  drivePower: 120000,
  engineBraking: 500,
  /** Brakes: total torque (N m) at full pedal, the front's share, and the
   * handbrake's torque on the rear (N m). Braking moves load forwards, so
   * the front's share is about what the front axle carries at 0.8 g: with
   * more on the rear, the rear wheels lock first and the car spins. */
  brakeTorque: 6000,
  brakeFront: 0.72,
  handbrakeTorque: 2500,
  /** Air drag ½ρCdA (kg/m) and rolling resistance coefficient. */
  drag: 0.42,
  rolling: 0.012,
};

/** Static load on the front and rear axles (N). */
export function axleLoads(): [number, number] {
  const w = CAR.mass * G;
  return [(w * CAR.b) / CAR.wheelbase, (w * CAR.a) / CAR.wheelbase];
}

const stiffened = new Map<string, Surface>();

/** The surface as one axle's tyres see it: its slope scaled by the axle's stiffness factor. */
export function axleSurface(s: Surface, stiffness: number): Surface {
  if (stiffness === 1) return s;
  const key = `${s.name}:${stiffness}`;
  let scaled = stiffened.get(key);
  if (!scaled) {
    scaled = { ...s, b: s.b * stiffness };
    stiffened.set(key, scaled);
  }
  return scaled;
}

/** Every surface's name, for choice parameters. */
export const SURFACE_NAMES = SURFACES.map((s) => s.name);
