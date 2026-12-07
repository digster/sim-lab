// The node-beam solver every Soft-Body Car is built on, as BeamNG builds
// its vehicles (and Rigs of Rods before it): point masses (nodes) joined by
// massless spring-dampers (beams), stepped explicitly at a fixed rate far
// above the frame rate (BeamNG's default is 0.5 ms, 2000 steps a second).
//
// Each beam carries BeamNG's four numbers, in its units:
//
//   spring    the beam's rate (N/m): force per metre of stretch
//   damp      its damping (N s/m): force per m/s of stretching
//   deform    the force (N) past which it bends for good: its rest length
//             moves so the force stays at the limit, and the work is gone
//   strength  the force (N) at which it breaks: it stops carrying force,
//             and what it held is gone
//
// and one of three kinds: NORMAL, SUPPORT (pushes back only when squeezed
// below its rest length: bump stops, and limits between parts) and HYDRO
// (its rest length follows an input: a steering rack). A beam whose rest
// length has flowed more than `limit` of its first length breaks too.
//
// The step is semi-implicit Euler: forces from the positions and
// velocities, then velocities, then positions. It is stable only while the
// step is short against the fastest vibration: 2/ω for the stiffest beam on
// the lightest node it joins. Every joule is counted, so a test can check
// that nothing is created: the work of the damping, friction and outside
// forces is taken at each node's mean velocity over the step, which is
// exactly what changes its kinetic energy in this integrator.

export type V3 = [number, number, number];

export const G = 9.81;

export const NORMAL = 0;
export const SUPPORT = 1;
export const HYDRO = 2;

export interface BeamSpec {
  spring: number;
  damp: number;
  deform?: number;
  strength?: number;
  kind?: number;
  /** HYDRO: the rest length is the built length times (1 + hydro × input). */
  hydro?: number;
  /** The rest length as a share of the built length (above 1 pushes the nodes apart: a preloaded spring; below 1 for a SUPPORT beam, the gap before it bites). */
  precompression?: number;
  /** How far the rest length may flow from its first value (a share) before the beam breaks. */
  limit?: number;
}

export interface Energy {
  /** Dissipated (J): by damping (beams' and contacts') and friction, by plastic flow, and with broken beams. */
  damped: number;
  plastic: number;
  broken: number;
  /** Work done on the nodes by forces from outside the beams and the ground: drive, brakes, tyres (J). */
  external: number;
}

export class NodeBeam {
  /** Nodes: position, velocity, force (x y z interleaved), mass, friction coefficient. */
  x = new Float64Array(0);
  v = new Float64Array(0);
  f = new Float64Array(0);
  /** The step's dissipative forces (damping, friction) and outside forces on each node, kept apart to count their work. */
  d = new Float64Array(0);
  e = new Float64Array(0);
  m = new Float64Array(0);
  mu = new Float64Array(0);
  /** Beams: ends, rate, damping, rest and first lengths, limits, kind, input factor, state. */
  a = new Int32Array(0);
  b = new Int32Array(0);
  k = new Float64Array(0);
  c = new Float64Array(0);
  rest = new Float64Array(0);
  first = new Float64Array(0);
  /** Each beam's rest length as set up (after any preload), against which bending is measured. */
  base = new Float64Array(0);
  deform = new Float64Array(0);
  strength = new Float64Array(0);
  limit = new Float64Array(0);
  kind = new Uint8Array(0);
  hydro = new Float64Array(0);
  /** How far a HYDRO beam has bent for good (m), on top of where its input puts it. */
  bend = new Float64Array(0);
  broken = new Uint8Array(0);
  /** The last step's force in each beam (N, + tension) and the elastic energy it stores (J). */
  force = new Float64Array(0);
  stored = new Float64Array(0);
  /** The hydros' input, −1 to 1 (the steering). */
  input = 0;
  energy: Energy = { damped: 0, plastic: 0, broken: 0, external: 0 };
  /** The ground contact's elastic energy, as the course last left it (J). */
  contactStored = 0;

  private building = { x: [] as number[], m: [] as number[], mu: [] as number[], beams: [] as [number, number, BeamSpec, number][] };

  get nodes(): number {
    return this.m.length;
  }

  get beams(): number {
    return this.a.length;
  }

  /** Adds a node at p (m) of mass m (kg) with a friction coefficient; returns its index. */
  node(p: V3, mass: number, mu = 0.6): number {
    this.building.x.push(...p);
    this.building.m.push(mass);
    this.building.mu.push(mu);
    return this.building.m.length - 1;
  }

  /** Adds a beam between nodes i and j; returns its index. */
  beam(i: number, j: number, spec: BeamSpec): number {
    if (i === j) throw new Error("a beam needs two nodes");
    const p = this.building.x;
    const length = Math.hypot(p[3 * j]! - p[3 * i]!, p[3 * j + 1]! - p[3 * i + 1]!, p[3 * j + 2]! - p[3 * i + 2]!);
    this.building.beams.push([i, j, spec, length]);
    return this.building.beams.length - 1;
  }

  /** The position of a node while building (or after). */
  at(i: number): V3 {
    const p = this.m.length > 0 ? this.x : this.building.x;
    return [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!];
  }

  /** Sets a node's mass while building. */
  setMass(i: number, mass: number): void {
    this.building.m[i] = mass;
  }

  /** A node's mass while building. */
  massOf(i: number): number {
    return this.building.m[i]!;
  }

  /** Ends the building: the nodes and beams go into typed arrays. */
  finish(): void {
    const { x, m, mu, beams } = this.building;
    this.x = Float64Array.from(x);
    this.v = new Float64Array(x.length);
    this.f = new Float64Array(x.length);
    this.d = new Float64Array(x.length);
    this.e = new Float64Array(x.length);
    this.m = Float64Array.from(m);
    this.mu = Float64Array.from(mu);
    const n = beams.length;
    this.a = Int32Array.from(beams.map((q) => q[0]));
    this.b = Int32Array.from(beams.map((q) => q[1]));
    this.k = Float64Array.from(beams.map((q) => q[2].spring));
    this.c = Float64Array.from(beams.map((q) => q[2].damp));
    this.first = Float64Array.from(beams.map((q) => q[3]));
    this.rest = Float64Array.from(beams.map((q) => q[3] * (q[2].precompression ?? 1)));
    this.deform = Float64Array.from(beams.map((q) => q[2].deform ?? Number.POSITIVE_INFINITY));
    this.strength = Float64Array.from(beams.map((q) => q[2].strength ?? Number.POSITIVE_INFINITY));
    this.limit = Float64Array.from(beams.map((q) => q[2].limit ?? 0.5));
    this.kind = Uint8Array.from(beams.map((q) => q[2].kind ?? NORMAL));
    this.hydro = Float64Array.from(beams.map((q) => q[2].hydro ?? 0));
    this.bend = new Float64Array(n);
    this.broken = new Uint8Array(n);
    this.force = new Float64Array(n);
    this.stored = new Float64Array(n);
    // A hydro's rest length is built from its first length; keep the
    // precompressed length as its base.
    for (let i = 0; i < n; i++) if (this.kind[i] === HYDRO) this.first[i] = this.rest[i]!;
    this.base = Float64Array.from(this.rest);
  }

  /** Takes the rest lengths as they are now (after a preload is set) as the ones bending is measured from. */
  setBase(): void {
    this.base = Float64Array.from(this.rest);
  }

  /** Sets every node moving at v (m/s), and resets the energy count. */
  launch(v: V3): void {
    for (let i = 0; i < this.nodes; i++) {
      this.v[3 * i] = v[0];
      this.v[3 * i + 1] = v[1];
      this.v[3 * i + 2] = v[2];
    }
    this.energy = { damped: 0, plastic: 0, broken: 0, external: 0 };
  }

  /** Starts a step: every node's force is its weight. */
  clear(): void {
    const f = this.f;
    f.fill(0);
    this.d.fill(0);
    this.e.fill(0);
    for (let i = 0; i < this.nodes; i++) f[3 * i + 1] = -this.m[i]! * G;
  }

  /** Adds every beam's force to the nodes' forces, bending and breaking beams as they go. */
  beamForces(): void {
    const { x, v, f, d, a, b, k, c, rest, first, deform, strength, limit, kind, hydro, bend, broken, force, stored } = this;
    const e = this.energy;
    for (let i = 0; i < a.length; i++) {
      if (broken[i]) continue;
      const p = 3 * a[i]!;
      const q = 3 * b[i]!;
      const dx = x[q]! - x[p]!;
      const dy = x[q + 1]! - x[p + 1]!;
      const dz = x[q + 2]! - x[p + 2]!;
      const L = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
      const ux = dx / L;
      const uy = dy / L;
      const uz = dz / L;
      const rate = (v[q]! - v[p]!) * ux + (v[q + 1]! - v[p + 1]!) * uy + (v[q + 2]! - v[p + 2]!) * uz;
      const kd = kind[i]!;
      if (kd === HYDRO) rest[i] = first[i]! * (1 + hydro[i]! * this.input) + bend[i]!;
      let spring = k[i]! * (L - rest[i]!);
      let damp = c[i]! * rate;
      if (kd === SUPPORT && spring > 0) {
        // A support beam only pushes.
        spring = 0;
        damp = 0;
      } else if (Math.abs(spring) > deform[i]!) {
        // Plastic flow: the rest length moves so the force stays at the
        // limit (a hydro keeps the move as its bend).
        const held = Math.sign(spring) * deform[i]!;
        const before = rest[i]!;
        rest[i] = L - held / k[i]!;
        if (kd === HYDRO) bend[i] = bend[i]! + rest[i]! - before;
        e.plastic += deform[i]! * Math.abs(rest[i]! - before);
        spring = held;
      }
      const total = spring + damp;
      const flowed = kd === HYDRO ? Math.abs(bend[i]! / first[i]!) : Math.abs(rest[i]! / first[i]! - 1);
      if (Math.abs(total) > strength[i]! || flowed > limit[i]!) {
        broken[i] = 1;
        e.broken += stored[i]!;
        stored[i] = 0;
        force[i] = 0;
        continue;
      }
      force[i] = total;
      stored[i] = (0.5 * spring * spring) / k[i]!;
      d[p] = d[p]! + damp * ux;
      d[p + 1] = d[p + 1]! + damp * uy;
      d[p + 2] = d[p + 2]! + damp * uz;
      d[q] = d[q]! - damp * ux;
      d[q + 1] = d[q + 1]! - damp * uy;
      d[q + 2] = d[q + 2]! - damp * uz;
      const fx = total * ux;
      const fy = total * uy;
      const fz = total * uz;
      f[p] = f[p]! + fx;
      f[p + 1] = f[p + 1]! + fy;
      f[p + 2] = f[p + 2]! + fz;
      f[q] = f[q]! - fx;
      f[q + 1] = f[q + 1]! - fy;
      f[q + 2] = f[q + 2]! - fz;
    }
  }

  /** Adds an outside force (N) to node i (its work is counted as the node moves). */
  push(i: number, fx: number, fy: number, fz: number): void {
    const p = 3 * i;
    this.f[p] = this.f[p]! + fx;
    this.f[p + 1] = this.f[p + 1]! + fy;
    this.f[p + 2] = this.f[p + 2]! + fz;
    this.e[p] = this.e[p]! + fx;
    this.e[p + 1] = this.e[p + 1]! + fy;
    this.e[p + 2] = this.e[p + 2]! + fz;
  }

  /** Adds a dissipative force (N: damping, friction) to node i (its work is counted as the node moves). */
  resist(i: number, fx: number, fy: number, fz: number): void {
    const p = 3 * i;
    this.f[p] = this.f[p]! + fx;
    this.f[p + 1] = this.f[p + 1]! + fy;
    this.f[p + 2] = this.f[p + 2]! + fz;
    this.d[p] = this.d[p]! + fx;
    this.d[p + 1] = this.d[p + 1]! + fy;
    this.d[p + 2] = this.d[p + 2]! + fz;
  }

  /**
   * Moves every node: velocities from the forces, then positions from the
   * velocities; counts the dissipative and outside forces' work at each
   * node's mean velocity over the step.
   */
  integrate(dt: number): void {
    const { x, v, f, d, e, m } = this;
    let lost = 0;
    let done = 0;
    for (let i = 0; i < m.length; i++) {
      const s = dt / m[i]!;
      for (let p = 3 * i; p < 3 * i + 3; p++) {
        const before = v[p]!;
        const after = before + f[p]! * s;
        const mean = 0.5 * (before + after) * dt;
        lost -= d[p]! * mean;
        done += e[p]! * mean;
        v[p] = after;
        x[p] = x[p]! + after * dt;
      }
    }
    this.energy.damped += lost;
    this.energy.external += done;
  }

  /** How far beam i has bent for good, as a share of its length. */
  bent(i: number): number {
    return this.kind[i] === HYDRO ? Math.abs(this.bend[i]! / this.first[i]!) : Math.abs(this.rest[i]! - this.base[i]!) / this.first[i]!;
  }

  /** Kinetic energy (J). */
  kinetic(): number {
    let s = 0;
    for (let i = 0; i < this.nodes; i++) {
      const p = 3 * i;
      s += 0.5 * this.m[i]! * (this.v[p]! ** 2 + this.v[p + 1]! ** 2 + this.v[p + 2]! ** 2);
    }
    return s;
  }

  /** Potential energy of the nodes' heights (J). */
  potential(): number {
    let s = 0;
    for (let i = 0; i < this.nodes; i++) s += this.m[i]! * G * this.x[3 * i + 1]!;
    return s;
  }

  /** Elastic energy in the beams at their current lengths (J). */
  elastic(): number {
    let s = 0;
    const { x, a, b, k, rest, kind, broken } = this;
    for (let i = 0; i < a.length; i++) {
      if (broken[i]) continue;
      const p = 3 * a[i]!;
      const q = 3 * b[i]!;
      const L = Math.hypot(x[q]! - x[p]!, x[q + 1]! - x[p + 1]!, x[q + 2]! - x[p + 2]!);
      const stretch = L - rest[i]!;
      if (kind[i] === SUPPORT && stretch > 0) continue;
      s += 0.5 * k[i]! * stretch * stretch;
    }
    return s;
  }

  /** Every joule: the energy now (with the ground contact's, `contact` J) and what has gone, less the outside work: constant if nothing is created. */
  total(contact = this.contactStored): number {
    const e = this.energy;
    return this.kinetic() + this.potential() + this.elastic() + contact + e.damped + e.plastic + e.broken - e.external;
  }

  /** The total mass (kg). */
  mass(): number {
    return this.m.reduce((s, m) => s + m, 0);
  }

  /** Whether every node is still somewhere sensible (the explicit step has not blown up). */
  sane(): boolean {
    for (let i = 0; i < this.x.length; i++) {
      const value = this.x[i]!;
      if (!Number.isFinite(value) || Math.abs(value) > 1e4) return false;
    }
    return true;
  }
}
