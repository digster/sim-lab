// The shallow-water equations: water as columns, each with a depth h and a
// velocity (u, v) that is the same from top to bottom,
//
//   ∂h/∂t + ∇·(h u) = 0,   ∂(h u)/∂t + ∇·(h u ⊗ u) + ½ g ∇h² = −g h ∇z,
//
// over a bed of height z. Waves travel at √(g h): slower in shallower
// water, so they bunch up and grow, and the crest, standing in deeper water
// than the trough, catches it up. When it does the front becomes a step, a
// bore, which is a broken wave.
//
// Solved by finite volumes: each cell's water changes by what crosses its
// four sides (so none is ever lost), with the flow at each side from the
// HLL Riemann solver (Harten, Lax and van Leer, 1983), slopes limited so
// steps stay steps, and Audusse's reconstruction of the bed (2004), which
// keeps still water exactly still over any bottom and lets it run dry.

export const G = 9.81;
const DRY = 1e-3;

export class Shallow {
  readonly nx: number;
  readonly ny: number;
  readonly dx: number;
  /** Bed height, depth, and momentum per area along x and y, by rows of x. */
  readonly z: Float64Array;
  readonly h: Float64Array;
  readonly p: Float64Array;
  readonly q: Float64Array;
  /** Foam on the water (0..1), and how wet the ground is. */
  readonly foam: Float32Array;
  readonly wet: Float32Array;
  time = 0;
  /** The incoming wave at the sea edge, as a height above still water, or null for a wall. */
  inflow: ((y: number, t: number) => number) | null = null;
  /** Manning's friction: 0.02 is smooth sand. */
  roughness = 0.022;
  private rh: Float64Array;
  private rp: Float64Array;
  private rq: Float64Array;
  private h0: Float64Array;
  private p0: Float64Array;
  private q0: Float64Array;
  private line: Float64Array[];
  private flat: Float32Array;

  constructor(nx: number, ny: number, dx: number, bed: (x: number, y: number) => number, surface: (x: number, y: number) => number) {
    this.nx = nx;
    this.ny = ny;
    this.dx = dx;
    const n = nx * ny;
    const f = (): Float64Array => new Float64Array(n);
    [this.z, this.h, this.p, this.q, this.rh, this.rp, this.rq, this.h0, this.p0, this.q0] = [f(), f(), f(), f(), f(), f(), f(), f(), f(), f()];
    this.foam = new Float32Array(n);
    this.flat = new Float32Array(n);
    this.wet = new Float32Array(n);
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        this.z[k] = bed((i + 0.5) * dx, (j + 0.5) * dx);
        this.h[k] = Math.max(0, surface((i + 0.5) * dx, (j + 0.5) * dx) - this.z[k]!);
      }
    }
    const m = Math.max(nx, ny) + 4;
    // Along one line, with two cells beyond each end: depth, surface, the two velocities, and each cell's values at its two sides.
    this.line = Array.from({ length: 12 }, () => new Float64Array(m));
  }

  /** The longest safe step (s). */
  limit(): number {
    let fast = 1e-6;
    for (let k = 0; k < this.h.length; k++) {
      const h = this.h[k]!;
      if (h < DRY) continue;
      const c = Math.sqrt(G * h);
      fast = Math.max(fast, Math.abs(this.p[k]!) / h + c, Math.abs(this.q[k]!) / h + c);
    }
    return (0.42 * this.dx) / fast;
  }

  /** Adds one line of cells' exchanges to the rates of change. `a` is the momentum along the line, `b` across it. */
  private sweep(first: number, stride: number, n: number, a: Float64Array, b: Float64Array, ra: Float64Array, rb: Float64Array, ends: "wall" | "loop" | "sea", y: number, t: number): void {
    const { h, z, rh } = this;
    const [H, S, U, V, hl, hr, sl, sr, ul, ur, vl, vr] = this.line as [Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array];
    for (let i = 0; i < n; i++) {
      const k = first + i * stride;
      const d = h[k]!;
      H[i + 2] = d;
      S[i + 2] = d + z[k]!;
      U[i + 2] = d > DRY ? a[k]! / d : 0;
      V[i + 2] = d > DRY ? b[k]! / d : 0;
    }
    // Beyond the ends: the other side of a loop, a mirror for a wall, or the open sea.
    for (let g = 0; g < 2; g++) {
      const lo = ends === "loop" ? n + 1 - g : 2 + g;
      const hi = ends === "loop" ? 2 + g : n + 1 - g;
      const flip = ends === "loop" ? 1 : -1;
      H[1 - g] = H[lo]!;
      S[1 - g] = S[lo]!;
      U[1 - g] = flip * U[lo]!;
      V[1 - g] = V[lo]!;
      H[n + 2 + g] = H[hi]!;
      S[n + 2 + g] = S[hi]!;
      U[n + 2 + g] = (ends === "loop" ? 1 : -1) * U[hi]!;
      V[n + 2 + g] = V[hi]!;
    }
    if (ends === "sea" && this.inflow) {
      // What comes in is the wave; what goes out is let go: each travels on its own characteristic u ± √(g/h) η.
      const bed = z[first]!;
      const rest = Math.max(0.1, -bed);
      const s = Math.sqrt(G / rest);
      const inward = 2 * s * this.inflow(y, t);
      const outward = U[2]! - s * S[2]!;
      const eta = (inward - outward) / (2 * s);
      for (const g of [0, 1]) {
        S[g] = eta;
        H[g] = Math.max(0, eta - bed);
        U[g] = (inward + outward) / 2;
        V[g] = 0;
      }
    }
    // Each cell's slope: the smaller of its two differences, or none at a peak (minmod).
    for (let i = 1; i < n + 3; i++) {
      const wetHere = H[i]! > DRY && H[i - 1]! > DRY && H[i + 1]! > DRY;
      const slope = (f: Float64Array): number => {
        if (!wetHere) return 0;
        const l = f[i]! - f[i - 1]!;
        const r = f[i + 1]! - f[i]!;
        return l * r <= 0 ? 0 : 0.5 * (Math.abs(l) < Math.abs(r) ? l : r);
      };
      const dh = slope(H);
      const ds = slope(S);
      const du = slope(U);
      const dv = slope(V);
      hl[i] = H[i]! - dh;
      hr[i] = H[i]! + dh;
      sl[i] = S[i]! - ds;
      sr[i] = S[i]! + ds;
      ul[i] = U[i]! - du;
      ur[i] = U[i]! + du;
      vl[i] = V[i]! - dv;
      vr[i] = V[i]! + dv;
    }
    const w = 1 / this.dx;
    for (let i = 1; i < n + 2; i++) {
      // The side between cell i and i + 1. The bed there is the higher of the two.
      const zL = sr[i]! - hr[i]!;
      const zR = sl[i + 1]! - hl[i + 1]!;
      const top = Math.max(zL, zR);
      const hL = Math.max(0, sr[i]! - top);
      const hR = Math.max(0, sl[i + 1]! - top);
      let fh = 0;
      let fa = 0;
      let fb = 0;
      if (hL > 0 || hR > 0) {
        const uL = ur[i]!;
        const uR = ul[i + 1]!;
        const cL = Math.sqrt(G * hL);
        const cR = Math.sqrt(G * hR);
        // The fastest waves each way; into a dry cell the front runs at u + 2c.
        const lo = hL <= 0 ? uR - 2 * cR : hR <= 0 ? uL - cL : Math.min(uL - cL, uR - cR);
        const hi = hR <= 0 ? uL + 2 * cL : hL <= 0 ? uR + cR : Math.max(uL + cL, uR + cR);
        const mL = hL * uL;
        const mR = hR * uR;
        const eL = mL * uL + 0.5 * G * hL * hL;
        const eR = mR * uR + 0.5 * G * hR * hR;
        if (lo >= 0) {
          fh = mL;
          fa = eL;
        } else if (hi <= 0) {
          fh = mR;
          fa = eR;
        } else {
          const d = 1 / (hi - lo);
          fh = (hi * mL - lo * mR + lo * hi * (hR - hL)) * d;
          fa = (hi * eL - lo * eR + lo * hi * (mR - mL)) * d;
        }
        // What moves across the line is carried by whichever way the water goes.
        fb = fh * (fh > 0 ? vr[i]! : vl[i + 1]!);
      }
      if (i > 1) {
        const k = first + (i - 2) * stride;
        rh[k] = rh[k]! - fh * w;
        ra[k] = ra[k]! - (fa + 0.5 * G * (hr[i]! * hr[i]! - hL * hL)) * w;
        rb[k] = rb[k]! - fb * w;
      }
      if (i < n + 1) {
        const k = first + (i - 1) * stride;
        rh[k] = rh[k]! + fh * w;
        ra[k] = ra[k]! + (fa + 0.5 * G * (hl[i + 1]! * hl[i + 1]! - hR * hR)) * w;
        rb[k] = rb[k]! + fb * w;
      }
    }
    // The bed's slope within each cell.
    for (let i = 2; i < n + 2; i++) {
      const k = first + (i - 2) * stride;
      ra[k] = ra[k]! - 0.5 * G * (hl[i]! + hr[i]!) * (sr[i]! - hr[i]! - sl[i]! + hl[i]!) * w;
    }
  }

  private rates(t: number): void {
    const { nx, ny } = this;
    this.rh.fill(0);
    this.rp.fill(0);
    this.rq.fill(0);
    for (let j = 0; j < ny; j++) this.sweep(j * nx, 1, nx, this.p, this.q, this.rp, this.rq, this.inflow ? "sea" : "wall", (j + 0.5) * this.dx, t);
    if (ny > 1) for (let i = 0; i < nx; i++) this.sweep(i, nx, ny, this.q, this.p, this.rq, this.rp, "loop", 0, t);
  }

  /** One step of Heun's method: a full step, another from there, and the average of the start and the end. */
  step(dt: number): void {
    const { h, p, q, h0, p0, q0, rh, rp, rq } = this;
    h0.set(h);
    p0.set(p);
    q0.set(q);
    for (let stage = 0; stage < 2; stage++) {
      this.rates(this.time + stage * dt);
      for (let k = 0; k < h.length; k++) {
        const a = stage === 0 ? 0 : 0.5;
        h[k] = Math.max(0, a * h0[k]! + (1 - a) * (h[k]! + dt * rh[k]!));
        p[k] = a * p0[k]! + (1 - a) * (p[k]! + dt * rp[k]!);
        q[k] = a * q0[k]! + (1 - a) * (q[k]! + dt * rq[k]!);
        if (h[k]! < DRY) p[k] = q[k] = 0;
      }
    }
    const drag = dt * G * this.roughness ** 2;
    if (drag > 0) {
      for (let k = 0; k < h.length; k++) {
        const d = h[k]!;
        if (d < DRY) continue;
        const u = Math.hypot(p[k]!, q[k]!) / d;
        const s = 1 / (1 + (drag * u) / d ** (4 / 3));
        p[k] = p[k]! * s;
        q[k] = q[k]! * s;
      }
    }
    this.time += dt;
  }

  /**
   * Foam and wet sand. A front is breaking when the surface there rises
   * faster than about a third of the wave's own speed (Kennedy et al.,
   * 2000); it whitens, and the foam drifts with the water and fades.
   */
  froth(dt: number, rising: Float64Array): void {
    const { nx, ny, h, p, q, foam, flat, wet, dx } = this;
    flat.set(foam);
    const keep = Math.exp(-dt / 5.5);
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        const d = h[k]!;
        wet[k] = d > 0.01 ? 1 : wet[k]! * Math.exp(-dt / 14);
        if (d < 0.012) {
          foam[k] = foam[k]! * Math.exp(-dt / 1.2);
          continue;
        }
        const x = Math.max(0, Math.min(nx - 1.001, i - ((p[k]! / d) * dt) / dx));
        let y = j - ((q[k]! / d) * dt) / dx;
        y = ((y % ny) + ny) % ny;
        const a = Math.floor(x);
        const b = Math.floor(y) % ny;
        const u = x - a;
        const v = y - Math.floor(y);
        const c = ((b + 1) % ny) * nx + a;
        const e = b * nx + a;
        const carried = (flat[e]! * (1 - u) + flat[e + 1]! * u) * (1 - v) + (flat[c]! * (1 - u) + flat[c + 1]! * u) * v;
        const speed = Math.sqrt(G * d);
        const breaking = Math.max(0, rising[k]! / speed - 0.18) * 9;
        foam[k] = Math.min(1, carried * keep + breaking * dt * 4);
      }
    }
  }

  volume(): number {
    return this.h.reduce((a, b) => a + b, 0) * this.dx * this.dx;
  }
}
