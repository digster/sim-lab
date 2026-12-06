// The powertrain pieces the Cars experiments share: an engine, an electric
// motor, friction couplings (clutches) solved between two spinning bodies,
// and a torque converter. Other experiments keep a copy of this file (an
// experiment can only list its own shared files); their tests check that the
// copy matches experiments/transmissions/shared/powertrain.ts.
//
// The drivetrain is a chain of devices, as BeamNG builds its powertrain:
// each device turns at its own speed and hands torque to the next. Where two
// devices are joined rigidly (gears, shafts) they move as one body, their
// inertias added through the ratio squared. Where they are joined by
// friction (a clutch) they are two bodies: the coupling passes whatever
// torque keeps them locked if it can, and slips at its capacity otherwise.

export const RPM = 60 / (2 * Math.PI);

/** A petrol engine: a full-load torque curve, friction (engine braking), idle governor, rev limiter, and stalling. */
export class Engine {
  /** Speed (rad/s). */
  omega = 850 / RPM;
  /** Flywheel and crank (kg m²). */
  readonly inertia = 0.18;
  readonly idle = 850 / RPM;
  readonly limit = 6800 / RPM;
  /** Below this speed (rad/s) under load the engine stalls. */
  readonly stallSpeed = 380 / RPM;
  stalled = false;
  /** Seconds left of the starter turning it over. */
  private starting = 0;
  /** Full-load torque (N m) at speeds (rpm): a 2-litre turbocharged petrol engine. */
  static readonly CURVE: readonly (readonly [number, number])[] = [
    [0, 0],
    [800, 120],
    [1500, 200],
    [2000, 260],
    [4500, 270],
    [5500, 255],
    [6500, 220],
    [7200, 180],
  ];

  /** Full-load torque (N m) at ω (rad/s). */
  static full(omega: number): number {
    const rpm = omega * RPM;
    const c = Engine.CURVE;
    for (let i = 1; i < c.length; i++) {
      if (rpm <= c[i]![0]) {
        const [r0, t0] = c[i - 1]!;
        const [r1, t1] = c[i]!;
        return t0 + ((t1 - t0) * (rpm - r0)) / (r1 - r0);
      }
    }
    return c[c.length - 1]![1];
  }

  /** Internal friction (N m), what engine braking is. */
  static friction(omega: number): number {
    return 12 + 0.022 * omega;
  }

  /** Peak power (W) and the speed it comes at (rad/s), from the curve. */
  static peakPower(): [number, number] {
    let best: [number, number] = [0, 0];
    for (let rpm = 1000; rpm <= 6800; rpm += 10) {
      const w = rpm / RPM;
      const p = Engine.full(w) * w;
      if (p > best[0]) best = [p, w];
    }
    return best;
  }

  /** Turns the starter: the engine catches after half a second (pressing it again meanwhile changes nothing). */
  start(): void {
    if (this.stalled && this.starting <= 0) this.starting = 0.5;
  }

  /**
   * The engine's net torque (N m) for a throttle: the full-load curve times
   * the throttle, an idle governor that opens it below idle speed, fuel cut
   * at the rev limit, less friction. Zero drive when stalled (the starter
   * spins it while starting).
   */
  torque(throttle: number, dt: number): number {
    if (this.stalled) {
      if (this.starting > 0) {
        this.starting -= dt;
        if (this.starting <= 0) {
          this.stalled = false;
          this.omega = Math.max(this.omega, this.idle);
        }
        return 80;
      }
      return -Engine.friction(this.omega) * (this.omega > 0 ? 1 : 0);
    }
    let open = throttle;
    if (this.omega < this.idle) open = Math.max(open, Math.min(0.35, (this.idle - this.omega) / (200 / RPM)));
    if (this.omega > this.limit) open = 0;
    return open * Engine.full(this.omega) - Engine.friction(this.omega);
  }

  /** Called after each step: an engine dragged below its stall speed dies. */
  check(): void {
    if (!this.stalled && this.omega < this.stallSpeed) this.stalled = true;
    if (this.stalled && this.starting <= 0) this.omega = Math.max(0, this.omega);
  }
}

/** An electric motor: constant torque to its base speed, constant power above it, and regeneration. */
export class Motor {
  omega = 0;
  readonly inertia = 0.06;
  readonly maxTorque = 310;
  readonly maxPower = 150000;
  readonly maxSpeed = 15000 / RPM;
  /** Regeneration when the pedal is off (N m, as gentle engine braking). */
  readonly coastRegen = 40;

  torque(throttle: number): number {
    const w = Math.abs(this.omega);
    const available = Math.min(this.maxTorque, this.maxPower / Math.max(w, 1));
    if (w > this.maxSpeed) return -this.coastRegen;
    if (throttle <= 0) return w > 5 ? -this.coastRegen * Math.sign(this.omega) : 0;
    return throttle * available;
  }
}

/** One side of a coupling: speed, inertia and the torque on it from everything but the coupling. */
export interface Side {
  omega: number;
  inertia: number;
  torque: number;
}

/** A friction coupling: its capacity (N m) and the driven side's speed ratio at it (coupling speed / driven speed). */
export interface Coupling {
  capacity: number;
  ratio: number;
}

export interface Coupled {
  /** New speeds of the driving and driven sides (rad/s). */
  driving: number;
  driven: number;
  /** Torque each coupling passes (N m, on its driving side, + driving the driven side). */
  torques: number[];
  /** The coupling holding the two sides together, or −1 if all slip. */
  locked: number;
  /** Heat the couplings made this step (J). */
  heat: number;
}

/**
 * One step of a driving body (an engine) and a driven body (the gearbox,
 * shafts and wheels, its speed taken at the wheels) joined by friction
 * couplings, each at its own ratio (a dual-clutch gearbox has two, one per
 * gear; a manual one). Every coupling slips at its capacity unless one can
 * hold the bodies together: that one is tried as rigid, the others slipping
 * across it, and kept if the torque it must carry is within its capacity.
 * Speeds that cross during a step are joined, keeping their momentum.
 */
export function couple(dt: number, a: Side, b: Side, couplings: Coupling[]): Coupled {
  const slips = couplings.map((c) => a.omega - b.omega * c.ratio);
  // A coupling already at (almost) no slip: try it as rigid.
  for (let i = 0; i < couplings.length; i++) {
    const c = couplings[i]!;
    if (Math.abs(slips[i]!) > 0.5 || c.capacity <= 0) continue;
    const others = couplings.map((o, j) => (j === i ? 0 : o.capacity * Math.sign(slips[j]!)));
    // The joined body, seen at the driven side: the driving inertia through
    // ratio i, the other couplings' torques circulating between the ratios.
    const inertia = b.inertia + a.inertia * c.ratio * c.ratio;
    const circulating = couplings.reduce((s, o, j) => s + (j === i ? 0 : others[j]! * (o.ratio - c.ratio)), 0);
    const accel = (a.torque * c.ratio + b.torque + circulating) / inertia;
    const needed = a.torque - others.reduce((s, t) => s + t, 0) - a.inertia * accel * c.ratio;
    if (Math.abs(needed) <= c.capacity) {
      // Join what slip is left at the speed that keeps the momentum (its
      // energy is heat), then move together.
      const joined = (b.inertia * b.omega + a.inertia * c.ratio * a.omega) / inertia;
      const joinHeat = Math.max(0, 0.5 * (a.inertia * a.omega ** 2 + b.inertia * b.omega ** 2) - 0.5 * inertia * joined ** 2);
      const driven = joined + accel * dt;
      const torques = others.map((t, j) => (j === i ? needed : t));
      const heat = joinHeat + torques.reduce((s, t, j) => s + Math.abs(t * (driven * c.ratio - driven * couplings[j]!.ratio)) * dt, 0);
      return { driving: driven * c.ratio, driven, torques, locked: i, heat };
    }
  }
  // All slipping.
  const torques = couplings.map((c, i) => c.capacity * Math.sign(slips[i]!));
  const total = torques.reduce((s, t) => s + t, 0);
  let driving = a.omega + (dt * (a.torque - total)) / a.inertia;
  let driven = b.omega + (dt * (b.torque + torques.reduce((s, t, i) => s + t * couplings[i]!.ratio, 0))) / b.inertia;
  let heat = torques.reduce((s, t, i) => s + Math.abs(t * slips[i]!) * dt, 0);
  let locked = -1;
  // Speeds that crossed at a coupling with grip: joined where they met.
  for (let i = 0; i < couplings.length; i++) {
    const c = couplings[i]!;
    if (c.capacity <= 0) continue;
    const after = driving - driven * c.ratio;
    if (slips[i] !== 0 && Math.sign(after) !== Math.sign(slips[i]!)) {
      const joined = (b.inertia * driven + a.inertia * c.ratio * driving) / (b.inertia + a.inertia * c.ratio * c.ratio);
      // Momentum is kept; the kinetic energy lost to the joining is heat too.
      const before = 0.5 * (a.inertia * driving * driving + b.inertia * driven * driven);
      driven = joined;
      driving = joined * c.ratio;
      heat += Math.max(0, before - 0.5 * (a.inertia * driving * driving + b.inertia * driven * driven));
      locked = i;
      break;
    }
  }
  return { driving, driven, torques, locked, heat };
}

/**
 * A torque converter: a pump (on the engine) flings oil at a turbine (on the
 * gearbox), and a stator between them redirects the oil so that, while the
 * turbine turns slower than the pump, it multiplies torque (twice, at
 * stall). The pump absorbs (n / K)² for engine speed n (rpm), the capacity
 * factor K rising as the speed ratio approaches 1; the turbine gets the
 * pump's torque times the torque ratio.
 */
export function converter(pump: number, turbine: number): { pumpTorque: number; turbineTorque: number; ratio: number } {
  if (pump <= 1e-6) return { pumpTorque: 0, turbineTorque: 0, ratio: 0 };
  const sr = Math.max(0, Math.min(0.999, turbine / pump));
  // Capacity factor (rpm per √(N m)): about 140 at stall.
  const k = (140 * (1 + 0.6 * sr * sr)) / Math.sqrt(1 - sr);
  const n = pump * RPM;
  const pumpTorque = (n / k) ** 2 * (turbine > pump ? -1 : 1);
  // Torque ratio: 2 at stall, falling to 1 at the coupling point (0.85).
  const tr = sr < 0.85 ? 2 - sr / 0.85 : 1;
  return { pumpTorque, turbineTorque: pumpTorque * tr, ratio: tr };
}

/**
 * The engine speeds (rad/s) to change up at for the quickest acceleration:
 * where the next gear's wheel force (full-load torque times the overall
 * ratio) overtakes this one's at the same road speed, or at the rev limit
 * if it never does. One per gear but the last.
 */
export function bestShifts(ratios: readonly number[], limit = 6700 / RPM): number[] {
  const out: number[] = [];
  for (let g = 0; g < ratios.length - 1; g++) {
    const step = ratios[g + 1]! / ratios[g]!;
    let shift = limit;
    for (let rpm = 2000; rpm <= limit * RPM; rpm += 5) {
      const w = rpm / RPM;
      if (Engine.full(w) * ratios[g]! <= Engine.full(w * step) * ratios[g + 1]!) {
        shift = w;
        break;
      }
    }
    out.push(shift);
  }
  return out;
}
