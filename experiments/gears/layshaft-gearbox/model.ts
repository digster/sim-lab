// A five-speed manual gearbox of the classic rear-wheel-drive layout, with
// the engine, clutch and car around it.
//
// The input shaft (from the clutch) carries one gear, in constant mesh with
// the layshaft below, so the layshaft always turns with the engine (1.435
// times slower). Every layshaft gear is always in mesh with a gear on the
// output shaft, and those output gears spin freely on it at their own
// speeds. A gear is chosen by sliding a synchroniser sleeve, splined to the
// output shaft, onto the chosen gear's dog teeth, locking that gear to the
// shaft; power then runs input → layshaft → chosen pair → output. Fourth
// locks the input shaft straight to the output (direct drive); reverse goes
// through an idler gear, which turns the output the other way.
//
// The sleeve can only engage when the gear and the shaft turn at the same
// speed. The synchroniser's cone clutch matches them first: pressed against
// the gear's cone, its friction speeds up or slows down the gear, and with
// it the layshaft, the input shaft and the clutch disc (which is why the
// clutch must be pressed: the cone cannot change the engine's speed too).
// Without synchromesh (a crash gearbox), the driver must match the speeds
// (double-declutching) or the dog teeth grind.

/** Constant-mesh pair (input, layshaft) and each gear's (layshaft, output) teeth. Reverse adds an idler. */
export const TEETH = {
  constant: [23, 33] as const,
  pairs: { 1: [16, 40], 2: [22, 34], 3: [28, 28], 5: [35, 21] } as Record<number, readonly [number, number]>,
  reverse: { lay: 15, idler: 18, output: 40 },
};

export type Gear = "N" | 1 | 2 | 3 | 4 | 5 | "R";
export const GEARS: Gear[] = [1, 2, 3, 4, 5, "R"];

/** Input shaft speed / output shaft speed in a gear (negative: the output turns backwards). */
export function ratio(gear: Gear): number {
  const r0 = TEETH.constant[1] / TEETH.constant[0];
  if (gear === "N") return 0;
  if (gear === 4) return 1;
  if (gear === "R") return -r0 * (TEETH.reverse.output / TEETH.reverse.lay);
  const [lay, out] = TEETH.pairs[gear]!;
  return r0 * (out / lay);
}

/** The layshaft's speed for an input speed (rad/s): it turns the other way, slower. */
export function layshaftSpeed(input: number): number {
  return (-input * TEETH.constant[0]) / TEETH.constant[1];
}

/** The speed of gear n's free gear on the output shaft (rad/s) when the input turns at `input`. */
export function freeGearSpeed(gear: Gear, input: number): number {
  if (gear === "N") return 0;
  if (gear === 4) return input;
  return input / ratio(gear);
}

export const ENGINE = {
  inertia: 0.18,
  idle: 850,
  limit: 6800,
  /** Full-throttle torque (N m) at these speeds (rpm). */
  curve: [
    [0, 90],
    [1000, 140],
    [2500, 190],
    [4000, 200],
    [5500, 185],
    [7000, 150],
  ] as const,
};
/** Input shaft, clutch disc, layshaft and gears, as an inertia on the input shaft (kg m²). */
export const INPUT_INERTIA = 0.025;
/** The clutch's capacity (N m), the synchroniser cone's torque on the input shaft (N m), and the dogs' speed tolerance (rad/s). */
export const CLUTCH_CAPACITY = 350;
export const SYNCHRO_TORQUE = 20;
export const DOG_TOLERANCE = 8;
/** The car behind the gearbox: final drive, wheel radius (m), mass (kg). */
export const CAR = { finalDrive: 3.9, radius: 0.31, mass: 1400 };

const RPM = 60 / (2 * Math.PI);

/** Full-throttle engine torque (N m) at ω (rad/s). */
export function engineTorque(omega: number): number {
  const rpm = omega * RPM;
  const c = ENGINE.curve;
  for (let i = 1; i < c.length; i++) {
    if (rpm <= c[i]![0]) {
      const [r0, t0] = c[i - 1]!;
      const [r1, t1] = c[i]!;
      return t0 + ((t1 - t0) * (rpm - r0)) / (r1 - r0);
    }
  }
  return c[c.length - 1]![1];
}

export interface Controls {
  throttle: number;
  brake: number;
  /** Clutch pedal, 0 (up, engaged) to 1 (down, released). */
  clutch: number;
  /** The lever's position. */
  lever: Gear;
}

export class Gearbox {
  /** Engine, input shaft and output shaft speeds (rad/s). */
  engine = ENGINE.idle / RPM;
  input = 0;
  output = 0;
  /** The gear the sleeves lock now. */
  engaged: Gear = "N";
  /** The gear the lever is trying to engage, while it is not yet. */
  pending: Gear | null = null;
  /** True while the dogs clash (no synchromesh, speeds unmatched). */
  grinding = false;
  /** Seconds the synchroniser has been working on the pending gear. */
  syncTime = 0;
  /** True while the clutch is not slipping. */
  locked = true;
  /** Clutch torque passed to the gearbox (N m), and engine torque (N m). */
  clutchTorque = 0;
  engineOut = 0;
  /** Messages for the view, newest last, and things to log. */
  events: string[] = [];
  synchromesh = true;

  /** Starts rolling in a gear at a road speed (m/s). */
  start(gear: Gear, speed: number): void {
    this.output = (speed / CAR.radius) * CAR.finalDrive;
    this.engaged = gear;
    this.pending = null;
    this.input = this.output * ratio(gear);
    this.engine = Math.max(this.input, ENGINE.idle / RPM);
  }

  /** Road speed (m/s). */
  speed(): number {
    return (this.output / CAR.finalDrive) * CAR.radius;
  }

  /** The car's inertia as seen by the output shaft (kg m²). */
  static carInertia(): number {
    return (CAR.mass * CAR.radius ** 2) / CAR.finalDrive ** 2;
  }

  /** Drag and rolling resistance as a torque on the output shaft (N m), opposing its turning. */
  private roadLoad(): number {
    const v = this.speed();
    const force = 0.42 * v * Math.abs(v) + 0.012 * CAR.mass * 9.81 * (v / Math.max(Math.abs(v), 0.3));
    return (force * CAR.radius) / CAR.finalDrive;
  }

  step(dt: number, c: Controls): void {
    // The lever: out of gear at once when moved; into a new gear once the
    // speeds match.
    if (c.lever !== this.engaged) {
      if (this.engaged !== "N") this.engaged = "N";
      if (c.lever !== "N" && this.pending !== c.lever) {
        this.pending = c.lever;
        this.syncTime = 0;
        this.grinding = false;
      }
      if (c.lever === "N") this.pending = null;
    }
    // Engine torque: throttle on the full-load curve, an idle governor, a
    // rev limiter, and friction (engine braking).
    const rpm = this.engine * RPM;
    let throttle = c.throttle;
    if (rpm < ENGINE.idle) throttle = Math.max(throttle, Math.min(1, (ENGINE.idle - rpm) / 300));
    if (rpm > ENGINE.limit) throttle = 0;
    this.engineOut = throttle * engineTorque(this.engine) - (8 + 0.025 * this.engine);
    // Clutch capacity; an anti-stall keeps the engine above 500 rpm by slipping.
    let capacity = CLUTCH_CAPACITY * (1 - c.clutch);
    if (rpm < 500) capacity *= Math.max(0, (rpm - 300) / 200);
    const load = this.roadLoad();
    const carJ = Gearbox.carInertia();
    // The synchroniser's cone works on the input shaft while a gear is pending.
    let sync = 0;
    if (this.pending !== null) {
      const target = this.output * ratio(this.pending);
      const gap = target - this.input;
      this.syncTime += dt;
      // Reverse has no synchroniser (as in most gearboxes): its dogs need
      // the input shaft to have stopped, as do every gear's in a crash box.
      if (this.synchromesh && this.pending !== "R") {
        sync = Math.sign(gap) * Math.min(SYNCHRO_TORQUE, (Math.abs(gap) * INPUT_INERTIA) / dt);
        if (Math.abs(gap) < 3) this.engage(this.pending);
      } else {
        this.grinding = Math.abs(gap) > DOG_TOLERANCE;
        if (!this.grinding) this.engage(this.pending);
      }
    }
    // Driven side: the input shaft alone in neutral, else the input shaft
    // and the car locked together (seen from the input shaft). The ratio is
    // read only now: the synchroniser may just have engaged a gear.
    const r = ratio(this.engaged);
    const inGear = this.engaged !== "N";
    const drivenJ = inGear ? INPUT_INERTIA + carJ / (r * r) : INPUT_INERTIA;
    // Driven-side torque besides the clutch (seen from the input shaft): road
    // load through the gear, or the box's own drag and the synchro.
    const drivenT = inGear ? -load / r : -0.5 * Math.sign(this.input) - 0.002 * this.input + sync;
    // Clutch: locked if it can carry what locking needs, else slipping.
    const slip = this.engine - this.input;
    const lockedAccel = (this.engineOut + drivenT) / (ENGINE.inertia + drivenJ);
    const needed = this.engineOut - ENGINE.inertia * lockedAccel;
    this.locked = Math.abs(slip) < 0.5 && Math.abs(needed) <= capacity;
    if (this.locked) {
      this.clutchTorque = needed;
      this.engine += lockedAccel * dt;
      this.input = this.engine;
    } else {
      this.clutchTorque = capacity * Math.sign(slip);
      const engine = this.engine + (dt * (this.engineOut - this.clutchTorque)) / ENGINE.inertia;
      const input = this.input + (dt * (this.clutchTorque + drivenT)) / drivenJ;
      // Lock when the speeds cross.
      if (Math.sign(engine - input) !== Math.sign(slip) && slip !== 0) {
        const mid = (engine * ENGINE.inertia + input * drivenJ) / (ENGINE.inertia + drivenJ);
        this.engine = mid;
        this.input = mid;
      } else {
        this.engine = engine;
        this.input = input;
      }
    }
    this.engine = Math.max(this.engine, 0);
    if (inGear) this.output = this.input / r;
    else this.output += (-load / carJ) * dt;
    // Brakes slow the output shaft towards rest, never past it: through the
    // gear they slow the input shaft (and, with the clutch locked, the engine).
    if (c.brake > 0) {
      const torque = (c.brake * 6000) / CAR.finalDrive;
      const spinning = inGear ? (INPUT_INERTIA + (this.locked ? ENGINE.inertia : 0)) * r * r : 0;
      const step = (torque * dt) / (carJ + spinning);
      this.output = Math.abs(this.output) <= step ? 0 : this.output - Math.sign(this.output) * step;
      if (inGear) {
        this.input = this.output * r;
        if (this.locked) this.engine = Math.max(this.input, 0);
      }
    }
  }

  private engage(gear: Gear): void {
    this.engaged = gear;
    this.pending = null;
    this.grinding = false;
    this.input = this.output * ratio(gear);
    this.events.push(`in ${gear === "R" ? "reverse" : `gear ${gear}`} after ${(this.syncTime * 1000).toFixed(0)} ms of synchronising`);
  }
}

export { RPM };
