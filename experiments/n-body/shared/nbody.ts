// What the two TypeScript N-body algorithms share: the bodies, the two
// colliding galaxies they start as, leapfrog time stepping, measurements of
// energy and momentum, and drawing. Each algorithm supplies only how the
// accelerations are computed.
//
// Units: G = 1; each galaxy has mass 1 and a disk about 1 across. Gravity is
// softened: a = G m r / (r² + ε²)^(3/2), so two stars passing close do not
// fling each other away (a star here stands for millions of real ones).

export class Bodies {
  readonly n: number;
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly vx: Float64Array;
  readonly vy: Float64Array;
  readonly m: Float64Array;
  readonly ax: Float64Array;
  readonly ay: Float64Array;
  /** Which galaxy each body started in (0 or 1), for colour. */
  readonly galaxy: Uint8Array;

  constructor(n: number) {
    this.n = n;
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    this.vx = new Float64Array(n);
    this.vy = new Float64Array(n);
    this.m = new Float64Array(n);
    this.ax = new Float64Array(n);
    this.ay = new Float64Array(n);
    this.galaxy = new Uint8Array(n);
  }
}

/** A small seeded random number generator (mulberry32). */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How the two galaxies are set up. */
export interface Encounter {
  /** Closest approach of the two centres on their parabolic orbit. */
  pericentre?: number;
  /** Turn the second disk against the orbit. */
  retrograde?: boolean;
  /** The disk's share of each galaxy's mass; the rest is the central mass. */
  disk?: number;
  seed?: number;
}

/**
 * Two disk galaxies on a collision course. Each: a central mass (standing
 * for its bulge and dark halo) and a disk of stars with exponential surface
 * density (scale length 0.25), each star on a circular orbit at the speed
 * the galaxy's pull at its radius sets (`inwardPull`). The galaxies start
 * 6 apart and fall towards each other on a parabolic orbit with closest
 * approach `pericentre`; `retrograde` turns the second disk against the
 * orbit (it then survives the encounter much better: Toomre and Toomre,
 * 1972).
 *
 * The disk's share matters: a cold disk heavy enough to matter to its own
 * gravity is unstable, clumps, and heats up (measured, one galaxy of 1000
 * stars alone for 6 time units: with 60% of the mass in the disk and
 * ε = 0.03, the radial velocity dispersion grows from 0.004 of the orbital
 * speed to 0.95 and 19% of stars are flung out; with 30% and ε = 0.1, to
 * 0.10 and 0.6%).
 */
export function collidingGalaxies(n: number, eps: number, encounter: Encounter = {}): Bodies {
  const { pericentre = 1.2, retrograde = false, disk = 0.3, seed = 1 } = encounter;
  const b = new Bodies(n);
  const rand = random(seed);
  const half = Math.floor(n / 2);
  // A parabolic orbit of two unit masses: relative speed √(2 G M / r).
  const separation = 6;
  const M = 2;
  // Relative position and velocity at separation d on a parabola with the
  // given pericentre q: angular momentum √(2 M q), speed √(2 M / d).
  const speed = Math.sqrt((2 * M) / separation);
  const angular = Math.sqrt(2 * M * pericentre);
  const vt = angular / separation;
  const vr = -Math.sqrt(Math.max(speed * speed - vt * vt, 0));
  for (let g = 0; g < 2; g++) {
    const sign = g === 0 ? -0.5 : 0.5;
    const cx = sign * separation;
    const cy = 0;
    const cvx = sign * vr;
    const cvy = sign * vt;
    const first = g === 0 ? 0 : half;
    const last = g === 0 ? half : n;
    const count = last - first;
    const core = first;
    // The core.
    b.x[core] = cx;
    b.y[core] = cy;
    b.vx[core] = cvx;
    b.vy[core] = cvy;
    b.m[core] = 1 - disk;
    b.galaxy[core] = g;
    const starMass = disk / (count - 1);
    // Stars' radii, sorted (inner stars first; particle-mesh/main.py and
    // gpu-direct draw the same numbers in the same order).
    const radii: number[] = [];
    for (let i = 1; i < count; i++) {
      // Exponential disk: radius from the gamma(2) distribution, cut at 1.2.
      let r = 0;
      do r = -0.25 * Math.log(rand() * rand());
      while (r > 1.2 || r < 0.03);
      radii.push(r);
    }
    radii.sort((p, q) => p - q);
    const spin = g === 1 && retrograde ? -1 : 1;
    // Positions first; the speeds need every star in place.
    const angles: number[] = [];
    for (let i = 1; i < count; i++) {
      const p = first + i;
      const r = radii[i - 1]!;
      const theta = rand() * 2 * Math.PI;
      angles.push(theta);
      b.x[p] = cx + r * Math.cos(theta);
      b.y[p] = cy + r * Math.sin(theta);
      b.m[p] = starMass;
      b.galaxy[p] = g;
    }
    // Each star on a circular orbit: v² = r × the galaxy's inward pull at r.
    const pull = inwardPull(b, first, last, cx, cy, eps);
    for (let i = 1; i < count; i++) {
      const p = first + i;
      const r = radii[i - 1]!;
      const theta = angles[i - 1]!;
      const v = Math.sqrt(r * pullAt(pull, r));
      b.vx[p] = cvx - spin * v * Math.sin(theta);
      b.vy[p] = cvy + spin * v * Math.cos(theta);
    }
  }
  return b;
}

/** Circles the inward pull is measured on, points around each, and the
 * largest radius (the disk's edge). */
const RINGS = 48;
const AROUND = 16;
const REACH = 1.2;

/**
 * A galaxy's inward pull, averaged around circles of radius 0, 1/48, …, 1
 * of REACH about its centre, from all its bodies (softened like the
 * forces). A flat disk does not pull like a ball of the same mass: using
 * only the mass inside a star's radius (as for a sphere) is up to 7% weak at
 * the disk's edge, and every star at that radius then starts the same
 * radial oscillation in step with the others, which shows as rings.
 */
export function inwardPull(b: Bodies, first: number, last: number, cx: number, cy: number, eps: number): Float64Array {
  const pull = new Float64Array(RINGS + 1);
  for (let k = 1; k <= RINGS; k++) {
    const radius = (REACH * k) / RINGS;
    let sum = 0;
    for (let a = 0; a < AROUND; a++) {
      const c = Math.cos((2 * Math.PI * a) / AROUND);
      const s = Math.sin((2 * Math.PI * a) / AROUND);
      const px = cx + radius * c;
      const py = cy + radius * s;
      let fx = 0;
      let fy = 0;
      for (let j = first; j < last; j++) {
        const dx = b.x[j]! - px;
        const dy = b.y[j]! - py;
        const r2 = dx * dx + dy * dy + eps * eps;
        const f = b.m[j]! / (r2 * Math.sqrt(r2));
        fx += dx * f;
        fy += dy * f;
      }
      // Inward: against the outward direction (c, s).
      sum -= fx * c + fy * s;
    }
    pull[k] = sum / AROUND;
  }
  return pull;
}

/** The pull at radius r, interpolated between the circles. */
function pullAt(pull: Float64Array, r: number): number {
  const t = Math.min((r / REACH) * RINGS, RINGS);
  const k = Math.min(Math.floor(t), RINGS - 1);
  const f = t - k;
  return pull[k]! * (1 - f) + pull[k + 1]! * f;
}

/** Fills b.ax, b.ay. */
export type Accelerate = (b: Bodies, eps: number, theta: number) => void;

/**
 * One leapfrog step (kick, drift, kick): half a step of velocity change,
 * a full step of motion, new accelerations, the other half kick. It is
 * symplectic: energy is not exactly kept, but its error stays bounded
 * instead of drifting, over any number of orbits.
 */
export function leapfrog(b: Bodies, dt: number, accelerate: Accelerate, eps: number, theta: number): void {
  for (let i = 0; i < b.n; i++) {
    b.vx[i] = b.vx[i]! + 0.5 * dt * b.ax[i]!;
    b.vy[i] = b.vy[i]! + 0.5 * dt * b.ay[i]!;
    b.x[i] = b.x[i]! + dt * b.vx[i]!;
    b.y[i] = b.y[i]! + dt * b.vy[i]!;
  }
  accelerate(b, eps, theta);
  for (let i = 0; i < b.n; i++) {
    b.vx[i] = b.vx[i]! + 0.5 * dt * b.ax[i]!;
    b.vy[i] = b.vy[i]! + 0.5 * dt * b.ay[i]!;
  }
}

/** Total energy (kinetic plus softened potential, direct sum). */
export function energy(b: Bodies, eps: number): number {
  let kinetic = 0;
  let potential = 0;
  for (let i = 0; i < b.n; i++) {
    kinetic += 0.5 * b.m[i]! * (b.vx[i]! ** 2 + b.vy[i]! ** 2);
    for (let j = i + 1; j < b.n; j++) {
      const dx = b.x[j]! - b.x[i]!;
      const dy = b.y[j]! - b.y[i]!;
      potential -= (b.m[i]! * b.m[j]!) / Math.sqrt(dx * dx + dy * dy + eps * eps);
    }
  }
  return kinetic + potential;
}

export function momentum(b: Bodies): [number, number] {
  let px = 0;
  let py = 0;
  for (let i = 0; i < b.n; i++) {
    px += b.m[i]! * b.vx[i]!;
    py += b.m[i]! * b.vy[i]!;
  }
  return [px, py];
}
