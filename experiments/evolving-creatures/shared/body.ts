// A creature and the world it is tried in, in two dimensions.
//
// A creature is a handful of joints linked by bones and muscles. A bone
// keeps its length. A muscle's length swings, L = L₀ (1 + a sin(2π(f t + φ))),
// and that is its whole controller: a clock and one phase per muscle, no
// senses. Every joint after the first two hangs on two others, so bones and
// muscles make triangles and the body holds its shape.
//
// It moves by position-based dynamics with compliance (XPBD; Macklin,
// Müller and Chentanez, 2016): predict where each joint goes, then pull
// linked joints to their lengths, stiffly for bones and softly for muscles
// (whose force is capped, and falls the faster they move, as real muscle's does). The ground stops joints and grips them
// with friction. In water there is no weight; instead each link pushes water
// aside, some twenty times harder sideways than along itself.

export interface Joint {
  x: number;
  y: number;
}
export interface Link {
  a: number;
  b: number;
  /** A muscle's swing as a share of its length (0 for a bone), and its phase in turns. */
  swing: number;
  phase: number;
}
export interface Genome {
  joints: Joint[];
  links: Link[];
  /** Beats a second. */
  beat: number;
}

export type Task = "Walk" | "Jump" | "Swim" | "Climb";
export const TASKS: Task[] = ["Walk", "Jump", "Swim", "Climb"];
/** How long each trial lasts (s), after half a second to settle. */
export const TRIAL: Record<Task, number> = { Walk: 12, Jump: 6, Swim: 12, Climb: 12 };
export const SETTLE = 0.5;
export const STEP = 1 / 120;
const PASSES = 5;
const GRAVITY = 9.81;
const GRIP = 0.9;
/** Give in metres per newton: a bone's, and a muscle's. */
const BONE = 1e-7;
const MUSCLE = 2.2e-4;
/** What a muscle can do: its strongest pull or push (N), and the speed of shortening (m/s) at which it has no force left. Together about 150 W, what real muscle of its weight manages. */
const STRONGEST = 250;
const FASTEST = 2.5;

/** The ground's height: flat, or for climbing a staircase whose steps grow taller. */
export function ground(task: Task, x: number): number {
  if (task !== "Climb" || x < 1.6) return 0;
  const k = Math.floor((x - 1.6) / 1.1) + 1;
  return 0.06 * k + 0.012 * k * (k - 1);
}

export class Body {
  readonly genome: Genome;
  readonly task: Task;
  readonly n: number;
  /** Joints: position, velocity, last position (x y each), and inverse mass. */
  readonly x: Float64Array;
  readonly v: Float64Array;
  private old: Float64Array;
  private w: Float64Array;
  readonly mass: number;
  private rest: Float64Array;
  private lambda: Float64Array;
  private strong: Float64Array;
  /** This step's push out of the ground, and friction's hold, for each joint (m). */
  private pressed: Float64Array;
  private gripped: Float64Array;
  private rate: Float64Array;
  time = 0;
  /** Steps in which some joint was on the ground, and the highest the whole body has been off it. */
  touching = 0;
  steps = 0;
  highest = 0;
  private from = 0;

  constructor(genome: Genome, task: Task) {
    this.genome = genome;
    this.task = task;
    const n = (this.n = genome.joints.length);
    this.x = new Float64Array(n * 2);
    this.v = new Float64Array(n * 2);
    this.old = new Float64Array(n * 2);
    this.w = new Float64Array(n);
    this.pressed = new Float64Array(n);
    this.gripped = new Float64Array(n);
    this.rest = new Float64Array(genome.links.length);
    this.lambda = new Float64Array(genome.links.length);
    this.strong = new Float64Array(genome.links.length);
    this.rate = new Float64Array(genome.links.length);
    let low = Infinity;
    for (const j of genome.joints) low = Math.min(low, j.y);
    genome.joints.forEach((j, i) => {
      this.x[i * 2] = j.x;
      this.x[i * 2 + 1] = j.y - low + 0.01;
    });
    // Weight: a kilogram a joint, and two a metre of link, shared by its ends.
    const m = new Float64Array(n).fill(1);
    genome.links.forEach((l, i) => {
      const L = Math.hypot(genome.joints[l.a]!.x - genome.joints[l.b]!.x, genome.joints[l.a]!.y - genome.joints[l.b]!.y);
      this.rest[i] = L;
      m[l.a] = m[l.a]! + L;
      m[l.b] = m[l.b]! + L;
    });
    this.mass = m.reduce((a, b) => a + b, 0);
    for (let i = 0; i < n; i++) this.w[i] = 1 / m[i]!;
  }

  /** The middle of the body (each joint counted equally). */
  middle(): [number, number] {
    let x = 0;
    let y = 0;
    for (let i = 0; i < this.n; i++) {
      x += this.x[i * 2]!;
      y += this.x[i * 2 + 1]!;
    }
    return [x / this.n, y / this.n];
  }

  step(): void {
    const { x, v, old, w, rest, lambda, n, task } = this;
    const { links, beat } = this.genome;
    const h = STEP;
    const swim = task === "Swim";
    if (swim) this.water(h);
    for (let i = 0; i < n; i++) {
      const k = i * 2;
      if (!swim) v[k + 1] = v[k + 1]! - GRAVITY * h;
      old[k] = x[k]!;
      old[k + 1] = x[k + 1]!;
      x[k] = x[k]! + v[k]! * h;
      x[k + 1] = x[k + 1]! + v[k + 1]! * h;
    }
    lambda.fill(0);
    this.pressed.fill(0);
    this.gripped.fill(0);
    // Each muscle's strength this step, from how fast its ends are moving together or apart.
    for (let l = 0; l < links.length; l++) {
      const k = links[l]!;
      if (k.swing === 0) continue;
      const a = k.a * 2;
      const b = k.b * 2;
      const dx = old[b]! - old[a]!;
      const dy = old[b + 1]! - old[a + 1]!;
      const rate = ((v[b]! - v[a]!) * dx + (v[b + 1]! - v[a + 1]!) * dy) / (Math.sqrt(dx * dx + dy * dy) || 1e-9);
      this.strong[l] = Math.max(0, 1 - Math.abs(rate) / FASTEST) * STRONGEST * h * h;
      this.rate[l] = rate;
    }
    // Muscles wake over the settling time, so nothing is kicked at the start.
    const awake = Math.min(1, this.time / SETTLE);
    let down = false;
    for (let pass = 0; pass < PASSES; pass++) {
      for (let l = 0; l < links.length; l++) {
        const k = links[l]!;
        const a = k.a * 2;
        const b = k.b * 2;
        const dx = x[b]! - x[a]!;
        const dy = x[b + 1]! - x[a + 1]!;
        const d = Math.sqrt(dx * dx + dy * dy) || 1e-9;
        const want = k.swing === 0 ? rest[l]! : rest[l]! * (1 + awake * k.swing * Math.sin(2 * Math.PI * (beat * this.time + k.phase)));
        const alpha = (k.swing === 0 ? BONE : MUSCLE) / (h * h);
        const wa = w[k.a]!;
        const wb = w[k.b]!;
        let dl = (-(d - want) - alpha * lambda[l]!) / (wa + wb + alpha);
        if (k.swing > 0) {
          // λ over h² is the push it gives. It may always resist being moved; what it cannot do is drive faster than FASTEST.
          const drive = this.rate[l]! >= 0 ? this.strong[l]! : STRONGEST * h * h;
          const resist = this.rate[l]! >= 0 ? STRONGEST * h * h : this.strong[l]!;
          dl = Math.max(-resist, Math.min(drive, lambda[l]! + dl)) - lambda[l]!;
        }
        lambda[l] = lambda[l]! + dl;
        const px = (dx / d) * dl;
        const py = (dy / d) * dl;
        x[a] = x[a]! - wa * px;
        x[a + 1] = x[a + 1]! - wa * py;
        x[b] = x[b]! + wb * px;
        x[b + 1] = x[b + 1]! + wb * py;
      }
      if (swim) continue;
      for (let i = 0; i < n; i++) {
        const k = i * 2;
        const g = ground(task, x[k]!);
        const deep = g - x[k + 1]!;
        if (deep <= 0 && this.pressed[i] === 0) continue;
        down = true;
        if (deep > 0.05 && ground(task, old[k]!) < g) {
          // Ran into a step's face: stopped by it, not lifted onto it.
          x[k] = old[k]!;
          x[k + 1] = Math.max(x[k + 1]!, ground(task, old[k]!));
          continue;
        }
        if (deep > 0) {
          x[k + 1] = g;
          this.pressed[i] = this.pressed[i]! + deep;
        }
        // Friction takes back sideways motion, up to its grip on the push. Both
        // are added up over the passes: judged pass by pass, the last ones
        // press too little to hold anything and a dead body creeps.
        const most = GRIP * this.pressed[i]!;
        const held = Math.max(-most, Math.min(most, this.gripped[i]! - (x[k]! - old[k]!)));
        x[k] = x[k]! + held - this.gripped[i]!;
        this.gripped[i] = held;
      }
    }
    for (let i = 0; i < n * 2; i++) {
      // Nothing built like this moves at 15 m/s; a solver gone wrong might.
      v[i] = Math.max(-15, Math.min(15, (x[i]! - old[i]!) / h));
    }
    this.time += h;
    this.steps++;
    if (down) this.touching++;
    if (this.time >= SETTLE && this.time < SETTLE + h) {
      this.from = this.middle()[0];
      this.highest = 0;
    }
    if (task === "Jump") {
      let low = Infinity;
      for (let i = 0; i < n; i++) low = Math.min(low, x[i * 2 + 1]!);
      this.highest = Math.max(this.highest, low);
    }
  }

  /** Water: each link is pushed back by the square of how fast it moves, far harder across itself than along. */
  private water(h: number): void {
    const { x, v, w } = this;
    for (const l of this.genome.links) {
      const a = l.a * 2;
      const b = l.b * 2;
      const dx = x[b]! - x[a]!;
      const dy = x[b + 1]! - x[a + 1]!;
      const L = Math.hypot(dx, dy) || 1e-9;
      const tx = dx / L;
      const ty = dy / L;
      for (const e of [a, b]) {
        const along = v[e]! * tx + v[e + 1]! * ty;
        const across = -v[e]! * ty + v[e + 1]! * tx;
        // Half the link belongs to each end; never more than would stop it in one step.
        const m = w[e / 2]! * h * L * 0.5;
        const fa = along * Math.min(1, m * 1.5 * Math.abs(along));
        const fc = across * Math.min(1, m * 30 * Math.abs(across));
        v[e] = v[e]! - fa * tx + fc * ty;
        v[e + 1] = v[e + 1]! - fa * ty - fc * tx;
      }
    }
  }

  /** How well it has done so far, in metres. */
  score(): number {
    if (this.time < SETTLE) return 0;
    const [x, y] = this.middle();
    if (this.task === "Jump") return this.highest;
    if (this.task === "Climb") {
      let g = 0;
      for (let i = 0; i < this.n; i++) g += ground("Climb", this.x[i * 2]!) / this.n;
      return 0.1 * (x - this.from) + 2 * g;
    }
    void y;
    return x - this.from;
  }
}

/** Runs a genome through its whole trial. A body that breaks the solver scores nothing. */
export function trial(genome: Genome, task: Task): { score: number; body: Body } {
  const body = new Body(genome, task);
  const steps = Math.round((SETTLE + TRIAL[task]) / STEP);
  for (let i = 0; i < steps; i++) body.step();
  const s = body.score();
  return { score: Number.isFinite(s) ? s : 0, body };
}
