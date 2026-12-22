// Three motors, from the same two facts: a current across a field is pushed,
// and a coil turning in a field makes a voltage of its own that works
// against the one driving it.
//
// SI units; angles in radians. Each keeps its rotor's angle and speed, and
// its currents.

export type Kind = "Brushed" | "Synchronous" | "Brushless" | "Induction";
export interface Drive {
  /** Brushed: the battery's voltage. The others: the turning field's strength, 0 to 1, and its turns a second. */
  volts: number;
  strength: number;
  hertz: number;
  /** The brake on the shaft (N m). */
  load: number;
}
/** Newton-metres an ampere (and volts for each radian a second), ohms, henries, and the rotor's inertia and rubbing. */
export const K = 0.05;
export const R = 0.6;
const L = 0.0012;
export const INERTIA = 2.2e-4;
const RUB = 2e-5;
/** The most current the drives give each phase (A). */
export const MOST = 6;
/** The induction motor's rotor: resistance, inductance, and how much of it the stator shares. */
const RR = 0.45;
const LR = 0.012;
const LM = 0.0112;
const DAMP = 1.5e-3;
const THIRD = (2 * Math.PI) / 3;

export class Motor {
  readonly kind: Kind;
  angle = 0.4;
  speed = 0;
  torque = 0;
  /** The current in each of three coils (A): on the rotor for the brushed motor, round the outside for the rest. */
  coils = [0, 0, 0];
  /** Where the turning field points, and the induction rotor's own flux (Wb, along two axes that stand still). */
  field = 0;
  flux: [number, number] = [0, 0];
  private current = 0;
  time = 0;

  constructor(kind: Kind) {
    this.kind = kind;
  }

  step(d: Drive, dt: number): void {
    let torque: number;
    if (this.kind === "Brushed") {
      // The commutator always feeds each coil so that it is pushed the same way round.
      const pushes = [0, 1, 2].map((i) => Math.sin(this.angle + i * THIRD));
      const grip = pushes.reduce((a, s) => a + Math.abs(s), 0) / 2;
      const back = K * this.speed * grip;
      const settle = (d.volts - back) / R;
      this.current = settle + (this.current - settle) * Math.exp((-R * dt) / L);
      this.coils = pushes.map((s) => this.current * Math.sign(s));
      torque = K * this.current * grip;
    } else {
      const amps = MOST * d.strength;
      if (this.kind === "Brushless") {
        // A sensor on the shaft keeps the field a quarter turn ahead of the rotor.
        this.field = this.angle + (Math.PI / 2) * (d.hertz >= 0 ? 1 : -1);
        // A real drive runs out of volts as the motor speeds up: its current fades towards the speed set.
        const top = 2 * Math.PI * Math.abs(d.hertz);
        const left = Math.max(0, Math.min(1, (top - Math.abs(this.speed)) / (0.12 * top + 1)));
        this.set(amps * left);
      } else {
        this.field += 2 * Math.PI * d.hertz * dt;
        this.set(amps);
      }
      const ix = this.vector()[0];
      const iy = this.vector()[1];
      if (this.kind === "Induction") {
        // The rotor's flux follows the stator's field with a lag, and is carried round with the rotor; exact over the step for a steady speed.
        const [fx, fy] = this.flux;
        const a = RR / LR;
        const c = Math.cos(this.speed * dt);
        const s = Math.sin(this.speed * dt);
        const keep = Math.exp(-a * dt);
        const drive = (1 - keep) * LM;
        this.flux = [keep * (fx * c - fy * s) + drive * ix, keep * (fx * s + fy * c) + drive * iy];
        torque = 1.5 * (LM / LR) * (this.flux[0] * iy - this.flux[1] * ix);
      } else {
        // A magnet for a rotor: pushed towards the field, hardest a quarter turn behind it.
        torque = 1.5 * K * (Math.cos(this.angle) * iy - Math.sin(this.angle) * ix);
        // Copper round the magnet calms its swinging about the field's speed.
        if (this.kind === "Synchronous") torque += DAMP * (2 * Math.PI * d.hertz - this.speed);
      }
    }
    this.torque = torque;
    // The brake holds against turning either way, and cannot start it.
    const drag = d.load + 0.0006;
    const free = torque - RUB * this.speed;
    if (Math.abs(this.speed) < 0.5 && Math.abs(free) < drag) this.speed *= 0.9;
    else this.speed += ((free - Math.sign(this.speed || free) * drag) / INERTIA) * dt;
    this.angle += this.speed * dt;
    this.time += dt;
  }
  /** Three-phase currents whose fields add up to one of `amps` pointing along `field`. */
  private set(amps: number): void {
    this.coils = [0, 1, 2].map((i) => amps * Math.cos(this.field - i * THIRD));
  }
  /** The three phases' currents as one arrow. */
  vector(): [number, number] {
    let x = 0;
    let y = 0;
    this.coils.forEach((c, i) => {
      x += (2 / 3) * c * Math.cos(i * THIRD);
      y += (2 / 3) * c * Math.sin(i * THIRD);
    });
    return [x, y];
  }
}

/** The torque a motor gives at a steady speed (rad/s), averaged over a turn. */
export function steady(kind: Kind, d: Drive, speed: number): number {
  const amps = MOST * d.strength;
  if (kind === "Brushed") {
    // Averages over a turn of the sum of |sin| over 2 (0.955), and of its square (0.913).
    return (K * d.volts * 0.955 - K * K * speed * 0.913) / R;
  }
  if (kind === "Brushless") {
    const top = 2 * Math.PI * Math.abs(d.hertz);
    return 1.5 * K * amps * Math.max(0, Math.min(1, (top - speed) / (0.12 * top + 1)));
  }
  const slip = 2 * Math.PI * d.hertz - speed;
  if (kind === "Induction") {
    const t = LR / RR;
    return (1.5 * (LM * LM) / LR) * amps * amps * ((slip * t) / (1 + (slip * t) ** 2));
  }
  // A synchronous motor turns at the field's speed or not at all.
  return Math.abs(slip) < 3 ? 1.5 * K * amps : DAMP * slip;
}
