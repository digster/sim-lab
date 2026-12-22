// A round bar magnet on the axis of coils and pipes, and what its movement
// drives round them.
//
// A magnet's field is that of the currents round its rim (Ampère): here a
// dozen loops or more along its length. The flux of one loop through another on the same
// axis is Maxwell's formula with two elliptic integrals. Move the magnet and
// the flux through a coil changes; that drives a current, dΦ/dt = −(R I + L
// dI/dt) (Faraday), which makes a field of its own that pushes back on the
// magnet (Lenz). The push follows from energy: F = I dΦ/dz.
//
// SI units throughout.

import { MU0 } from "../shared/units.ts";

/** Complete elliptic integrals K and E of parameter m = k², by the arithmetic-geometric mean. */
export function elliptic(m: number): [number, number] {
  let a = 1;
  let b = Math.sqrt(1 - m);
  let sum = m / 2;
  let c = Math.sqrt(m);
  let p = 0.5;
  for (let i = 0; i < 12 && c > 1e-12; i++) {
    c = (a - b) / 2;
    [a, b] = [(a + b) / 2, Math.sqrt(a * b)];
    p *= 2;
    sum += p * c * c;
  }
  const K = Math.PI / (2 * a);
  return [K, K * (1 - sum)];
}

/** Mutual inductance (H) of two loops of radii a and b, a distance z apart on one axis (Maxwell). */
export function mutual(a: number, b: number, z: number): number {
  const m = (4 * a * b) / ((a + b) ** 2 + z * z);
  const k = Math.sqrt(m);
  const [K, E] = elliptic(Math.min(m, 1 - 1e-12));
  return MU0 * Math.sqrt(a * b) * ((2 / k - k) * K - (2 / k) * E);
}

export interface Magnet {
  radius: number;
  length: number;
  /** Magnetisation as a field (T), and density (kg/m³). */
  strength: number;
  density: number;
}
export const massOf = (m: Magnet): number => Math.PI * m.radius ** 2 * m.length * m.density;

/** The magnet's flux through one loop of radius b whose plane is z away from the magnet's middle (Wb). */
export function flux(m: Magnet, b: number, z: number): number {
  const loops = Math.max(12, Math.ceil((4 * m.length) / m.radius));
  const current = (m.strength / MU0) * (m.length / loops);
  let s = 0;
  for (let i = 0; i < loops; i++) s += mutual(m.radius, b, z - ((i + 0.5) / loops - 0.5) * m.length);
  return s * current;
}

/** Flux through a loop of radius b at every distance, tabulated once: value and slope by interpolation. */
export class FluxTable {
  private phi: Float64Array;
  private reach: number;
  private n: number;
  constructor(m: Magnet, b: number, reach: number, n = 600) {
    this.reach = reach;
    this.n = n;
    // Even in z: one side is enough. One point past each end for the slopes.
    this.phi = Float64Array.from({ length: n + 2 }, (_, i) => flux(m, b, (i / n) * reach));
  }
  at(z: number): number {
    const u = (Math.abs(z) / this.reach) * this.n;
    if (u >= this.n) return 0;
    const i = Math.floor(u);
    return this.phi[i]! + (this.phi[i + 1]! - this.phi[i]!) * (u - i);
  }
  slope(z: number): number {
    const u = (Math.abs(z) / this.reach) * this.n;
    if (u >= this.n) return 0;
    const i = Math.floor(u);
    const h = this.reach / this.n;
    const d = (k: number): number => (k === 0 ? 0 : (this.phi[k + 1]! - this.phi[k - 1]!) / (2 * h));
    return Math.sign(z) * (d(i) + (d(Math.min(i + 1, this.n)) - d(i)) * (u - i));
  }
}

/** A coil of wire: `turns` loops along `length`, closed through a lamp. */
export class Coil {
  readonly table: FluxTable;
  readonly radius: number;
  readonly length: number;
  readonly turns: number;
  /** Ohms, wire and lamp together, and henries. */
  resistance: number;
  readonly inductance: number;
  current = 0;
  constructor(m: Magnet, radius: number, length: number, turns: number, resistance: number) {
    this.radius = radius;
    this.length = length;
    this.turns = turns;
    this.resistance = resistance;
    this.table = new FluxTable(m, radius, 0.6);
    // Wheeler's formula for a short solenoid.
    this.inductance = (MU0 * turns * turns * Math.PI * radius * radius) / (length + 0.9 * radius);
  }
  private over(f: (z: number) => number, z: number): number {
    // The turns taken nine at a time along the coil.
    let s = 0;
    for (let i = 0; i < 9; i++) s += f(z - ((i + 0.5) / 9 - 0.5) * this.length);
    return (s / 9) * this.turns;
  }
  /** Flux linked with all its turns when the magnet is z above its middle. */
  linked(z: number): number {
    return this.over((q) => this.table.at(q), z);
  }
  slope(z: number): number {
    return this.over((q) => this.table.slope(q), z);
  }
  /** Drives the current for dt with the magnet passing at speed v; returns the force on the magnet (N, along +z). */
  step(z: number, v: number, dt: number): { emf: number; force: number } {
    const k = this.slope(z);
    const emf = -k * v;
    // L dI/dt = emf − R I, solved exactly over the step.
    const settle = emf / this.resistance;
    const before = this.current;
    this.current = settle + (before - settle) * Math.exp((-this.resistance * dt) / this.inductance);
    return { emf, force: ((before + this.current) / 2) * k };
  }
}

/** A metal pipe: rings of it, each with a current of its own. The drag at speed v is c v; this finds c (N s/m). */
export function pipeDrag(m: Magnet, inner: number, wall: number, conductivity: number): number {
  const b = inner + wall / 2;
  const table = new FluxTable(m, b, 0.4);
  // Each ring of height dz has resistance 2πb / (σ w dz), and takes (v dΦ/dz)² / R: summed along the pipe.
  let s = 0;
  const dz = 0.0004;
  for (let z = -0.39; z < 0.39; z += dz) s += table.slope(z) ** 2 * dz;
  return (s * conductivity * wall) / (2 * Math.PI * b);
}
