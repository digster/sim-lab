// LuGre friction (Canudas de Wit, Olsson, Åström and Lischinsky, 1995),
// and its tyre form (Canudas de Wit, Tsiotras, Velenis, Basset and
// Gissinger, 2003).
//
// The contact is a brush with one average bristle, its deflection z a
// state of its own:
//
//     dz/dt = w − (σ0 |w| / g(|w|)) z − κ0 |ωR| z
//     F / Fn = σ0 z + σ1 dz/dt + σ2 w
//     g(v) = μc + (μs − μc) e^(−√(|v| / vs))
//
// w is the sliding velocity of the tread over the road. While nothing
// slides (w = 0), z holds still: a parked car rests on its bristles' twist
// with no motion at all, up to the static friction μs. Once sliding, z
// settles to g(|w|)/σ0, so the friction is g: μs at the start of sliding,
// falling towards μc as it gets faster (the Stribeck effect), which is
// what makes stick-slip.
//
// The κ0 term is the tyre's own: rolling carries twisted bristles out of
// the patch and fresh ones in. A constant κ0 makes the force creep up to
// friction far too slowly, so κ0 is chosen, as in the 2003 paper, for the
// one average bristle to give the same steady force as a whole patch of
// length L of them (the distributed model):
//
//     F / Fn = g · h,   h = 1 − (1 − e^(−x)) / x,   x = σ0 L |w| / (|ωR| g)
//
// At small slip the slip stiffness is σ0 L / 2; at large slip h → 1 and
// the force is the sliding friction.

import { num, type Params, type RigInput, type RigOutput, type TyreModel } from "../shared/rig.ts";
import { magicFormula, type Surface } from "../shared/tyre.ts";

/** Slip stiffness per newton of load the rolling tyre should have (as the other models). */
const SLIP_STIFFNESS = 19;
/** Contact length (m) of the distributed model the average bristle stands for. */
export const PATCH = 0.14;
/** Bristle stiffness, per newton of normal load (1/m), so the slip stiffness
 * σ0 L / 2 is the other models': 1 mm of twist carries 0.27 of the load. */
export const SIGMA0 = (2 * SLIP_STIFFNESS) / PATCH;
/** Viscous friction, per newton of normal load (s/m). */
export const SIGMA2 = 0.002;

/**
 * The rolling term κ0 |ωR| for sliding speed w (and friction g = g(w)):
 * the one that makes the average bristle's steady force g·h, the whole
 * patch's. Zero when the wheel does not turn.
 */
export function rollingRate(w: number, rim: number, friction: number): number {
  if (rim === 0) return 0;
  const x = (SIGMA0 * PATCH * Math.abs(w)) / (Math.abs(rim) * friction);
  // κ0 = (1 − h) x / (h L); near x = 0 its series, 2 (1 − x/6) / L.
  const kappa0 = x < 1e-3 ? (2 * (1 - x / 6)) / PATCH : (() => {
    const h = 1 - (1 - Math.exp(-x)) / x;
    return ((1 - h) * x) / (h * PATCH);
  })();
  return kappa0 * Math.abs(rim);
}

/** The friction law's parameters from the sketch's. */
export interface Friction {
  muStatic: number;
  muSliding: number;
  stribeck: number;
  sigma1: number;
}

export function friction(s: Surface, params: Params): Friction {
  return {
    muStatic: s.mu,
    muSliding: s.mu * num(params, "sliding", 0.7),
    stribeck: num(params, "stribeck", 5),
    sigma1: num(params, "damping", 4),
  };
}

/** The Stribeck curve: friction while sliding at speed v. */
export function g(f: Friction, v: number): number {
  return f.muSliding + (f.muStatic - f.muSliding) * Math.exp(-Math.sqrt(Math.abs(v) / f.stribeck));
}

/** One bristle state in 1D or 2D, stepped exactly for inputs held over the step. */
export class Bristles {
  z = [0, 0];

  reset(): void {
    this.z = [0, 0];
  }

  /**
   * Advances the deflection for sliding velocity (wx, wy) and rim speed
   * |ωR| over dt; returns the force per newton of load (F / Fn).
   */
  step(f: Friction, wx: number, wy: number, rimSpeed: number, dt: number): [number, number] {
    const w = Math.hypot(wx, wy);
    const gw = g(f, w);
    const rate = (SIGMA0 * w) / gw + rollingRate(w, rimSpeed, gw);
    const phi = rate * dt > 1e-9 ? (1 - Math.exp(-rate * dt)) / rate : dt;
    const [zx, zy] = this.z as [number, number];
    const nx = zx + (wx - rate * zx) * phi;
    const ny = zy + (wy - rate * zy) * phi;
    this.z = [nx, ny];
    const dzx = (nx - zx) / dt;
    const dzy = (ny - zy) / dt;
    return [SIGMA0 * nx + f.sigma1 * dzx + SIGMA2 * wx, SIGMA0 * ny + f.sigma1 * dzy + SIGMA2 * wy];
  }
}

/** The rig's sliding velocity and rim speed for a slip at road speed v. */
function motion(input: RigInput): { wx: number; wy: number; rim: number } {
  const v = input.speed;
  return { wx: v * input.kappa, wy: v * Math.tan(input.alpha), rim: v * (1 + input.kappa) };
}

/** The force once the bristle has settled. */
export function lugreSteady(input: RigInput, params: Params): RigOutput {
  const f = friction(input.surface, params);
  const { wx, wy, rim } = motion(input);
  const w = Math.hypot(wx, wy);
  const gw = g(f, w);
  const rate = (SIGMA0 * w) / gw + rollingRate(w, rim, gw);
  if (rate <= 0) return { fx: 0, fy: 0 };
  const fx = input.load * (SIGMA0 * (wx / rate) + SIGMA2 * wx);
  const fy = input.load * (SIGMA0 * (wy / rate) + SIGMA2 * wy);
  return { fx, fy };
}

const rigBristles = new Bristles();

export const model: TyreModel = {
  steady: lugreSteady,
  step(input, dt, params) {
    const f = friction(input.surface, params);
    const { wx, wy, rim } = motion(input);
    const [px, py] = rigBristles.step(f, wx, wy, rim, dt);
    const [zx, zy] = rigBristles.z as [number, number];
    // The one average bristle, drawn as a row of identical ones along the
    // patch: orange once its twist reaches the sliding limit g/σ0.
    const w = Math.hypot(wx, wy);
    const sliding = (SIGMA0 * Math.hypot(zx, zy)) / g(f, w) > 0.95;
    const bristles = [];
    for (let i = 0; i < 12; i++) bristles.push({ x: (PATCH / 2) * (1 - (2 * i + 1) / 12), dx: zx, dy: zy, sliding });
    return { fx: input.load * px, fy: input.load * py, bristles, halfLength: PATCH / 2 };
  },
  reset() {
    rigBristles.reset();
  },
};

/**
 * Friction from a plain slip formula for a locked wheel sliding at v: the
 * Magic Formula of the slip v / max(|v|, floor). Without the floor the slip
 * would be ±1 at any speed, flipping sign through zero (and a simulation
 * chatters); with it, friction near rest is a stiff damper, so it can only
 * hold a load by moving: on a slope the car creeps.
 */
export function slipFormulaFriction(s: Surface, v: number, floor = 0.5): number {
  const slip = v / Math.max(Math.abs(v), floor);
  return magicFormula(slip, s.b, s.c, s.mu, s.e);
}
