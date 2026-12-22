// The sea as a sum of waves, and a small copy of it on the CPU.
//
// Oceanographers describe a sea by its spectrum: how much of the height's
// variance each wave holds. JONSWAP (Hasselmann et al., 1973) gives it for a
// wind of speed U that has blown over F metres of water: a peak at
//   ω_p = 22 (g² / (U F))^(1/3)
// that young seas have sharper. Each wave of the grid gets a random size
// drawn from that spectrum and a random phase (Tessendorf, 2001), and turns
// at the speed deep water gives it, ω = √(g k). The heights are then one
// inverse Fourier transform, which the GPU does at 256 × 256 for each of two
// tiles; the CPU does the longest waves of the first tile at 64 × 64, enough
// to know where the water is under a boat.

import { gaussian, random } from "../shared/kit.ts";

export const G = 9.81;
/** Waves along each side of a tile. */
export const SIZE = 256;
/** The two tiles' widths (m), and the wavenumber where one hands over to the other. */
export const TILES = [240, 27] as const;
export const HANDOVER = (2 * Math.PI * 6) / TILES[1];

export interface Sea {
  /** Wind (m/s), the way it blows (radians), and the open water behind it (m). */
  wind: number;
  heading: number;
  fetch: number;
  seed: number;
}

/** JONSWAP: variance per rad/s at angular frequency ω. */
export function jonswap(w: number, sea: Sea): number {
  if (w <= 0) return 0;
  const alpha = 0.076 * (sea.wind ** 2 / (sea.fetch * G)) ** 0.22;
  const peak = 22 * (G ** 2 / (sea.wind * sea.fetch)) ** (1 / 3);
  const sigma = w <= peak ? 0.07 : 0.09;
  const r = Math.exp(-((w - peak) ** 2) / (2 * sigma ** 2 * peak ** 2));
  return ((alpha * G ** 2) / w ** 5) * Math.exp(-1.25 * (peak / w) ** 4) * 3.3 ** r;
}

/** The significant wave height (m): the mean of the highest third of the waves, 4 √variance. */
export function significant(sea: Sea): number {
  let m0 = 0;
  for (let w = 0.05; w < 20; w += 0.005) m0 += jonswap(w, sea) * 0.005;
  return 4 * Math.sqrt(m0);
}

/** Variance per unit of wavenumber area: the spectrum turned from ω to k, and spread about the wind as cos⁴ (a little of it against). */
function density(kx: number, kz: number, sea: Sea): number {
  const k = Math.hypot(kx, kz);
  if (k < 1e-6) return 0;
  const w = Math.sqrt(G * k);
  const c = (kx * Math.cos(sea.heading) + kz * Math.sin(sea.heading)) / k;
  // ∫ cos⁴ over the forward half is 3π/8; ripples shorter than 5 mm of capillarity are left out.
  const spread = ((c > 0 ? 0.95 : 0.05) * c ** 4) / ((3 * Math.PI) / 8);
  return (jonswap(w, sea) * spread * (G / (2 * w))) / k;
}

/** Each wave's starting size and phase, h₀(k), for a tile: two numbers a wave, in the FFT's order (k = 0 first, negative waves in the second half). */
export function amplitudes(tile: number, sea: Sea): Float32Array {
  const L = TILES[tile]!;
  const dk = (2 * Math.PI) / L;
  const out = new Float32Array(SIZE * SIZE * 2);
  const rand = random(sea.seed * 7919 + tile);
  for (let j = 0; j < SIZE; j++) {
    for (let i = 0; i < SIZE; i++) {
      const a = gaussian(rand);
      const b = gaussian(rand);
      const kx = (i < SIZE / 2 ? i : i - SIZE) * dk;
      const kz = (j < SIZE / 2 ? j : j - SIZE) * dk;
      const k = Math.hypot(kx, kz);
      if (i === SIZE / 2 || j === SIZE / 2 || (tile === 0 ? k >= HANDOVER : k < HANDOVER)) continue;
      const s = Math.sqrt((density(kx, kz, sea) * dk * dk) / 4);
      out[(j * SIZE + i) * 2] = a * s;
      out[(j * SIZE + i) * 2 + 1] = b * s;
    }
  }
  return out;
}

/** An n × n complex transform in place, e^{+i}: re and im by rows. */
export function transform(re: Float64Array, im: Float64Array, n: number): void {
  const cos = new Float64Array(n / 2);
  const sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / n);
    sin[i] = Math.sin((2 * Math.PI * i) / n);
  }
  const line = (start: number, step: number): void => {
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        const a = start + i * step;
        const b = start + j * step;
        [re[a], re[b]] = [re[b]!, re[a]!];
        [im[a], im[b]] = [im[b]!, im[a]!];
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1;
      const skip = n / len;
      for (let i = 0; i < n; i += len) {
        for (let k = 0; k < half; k++) {
          const a = start + (i + k) * step;
          const b = a + half * step;
          const c = cos[k * skip]!;
          const s = sin[k * skip]!;
          const x = re[b]! * c - im[b]! * s;
          const y = re[b]! * s + im[b]! * c;
          re[b] = re[a]! - x;
          im[b] = im[a]! - y;
          re[a] = re[a]! + x;
          im[a] = im[a]! + y;
        }
      }
    }
  };
  for (let j = 0; j < n; j++) line(j * n, 1);
  for (let i = 0; i < n; i++) line(i, n);
}

/** The long waves of the first tile, on the CPU: the water's height and motion anywhere. */
export class Swell {
  readonly n: number;
  private h0: Float32Array;
  /** Height, and displacement along x and z, now and a moment ago. */
  private now = { h: new Float64Array(0), x: new Float64Array(0), z: new Float64Array(0) };
  private last = this.now;
  private gap = 1;
  private time = Number.NaN;
  private choppy = 1;

  constructor(h0: Float32Array, n = 64) {
    this.h0 = h0;
    this.n = n;
  }

  /** Works out the surface at time t, with waves pinched sideways by `choppy`. */
  update(t: number, choppy: number): void {
    const n = this.n;
    const dk = (2 * Math.PI) / TILES[0];
    const ar = new Float64Array(n * n);
    const ai = new Float64Array(n * n);
    const br = new Float64Array(n * n);
    const bi = new Float64Array(n * n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const u = i < n / 2 ? i : i - n;
        const v = j < n / 2 ? j : j - n;
        if (u === -n / 2 || v === -n / 2) continue;
        const [r, s] = wave(this.h0, u, v, t, dk);
        const k = Math.hypot(u, v) || 1;
        const at = j * n + i;
        // Displacement is i k/|k| h. Two real fields share one transform: height + i × x-displacement.
        const dxr = (-s * u) / k;
        const dxi = (r * u) / k;
        ar[at] = r - dxi;
        ai[at] = s + dxr;
        br[at] = (-s * v) / k;
        bi[at] = (r * v) / k;
      }
    }
    transform(ar, ai, n);
    transform(br, bi, n);
    this.last = this.now.h.length ? this.now : { h: ar, x: ai, z: br };
    this.gap = Number.isFinite(this.time) ? Math.max(1e-3, t - this.time) : 1;
    this.now = { h: ar, x: ai, z: br };
    this.time = t;
    this.choppy = choppy;
  }

  private read(f: Float64Array, x: number, z: number): number {
    const n = this.n;
    const u = (x / TILES[0]) * n;
    const v = (z / TILES[0]) * n;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const a = u - i;
    const b = v - j;
    const w = (q: number): number => ((q % n) + n) % n;
    const p = w(j) * n;
    const q = w(j + 1) * n;
    return (f[p + w(i)]! * (1 - a) + f[p + w(i + 1)]! * a) * (1 - b) + (f[q + w(i)]! * (1 - a) + f[q + w(i + 1)]! * a) * b;
  }

  /** Where the water that is now at (x, z) belongs when still: the sideways displacement undone. */
  private home(x: number, z: number): [number, number] {
    let a = x;
    let b = z;
    for (let k = 0; k < 4; k++) {
      const dx = this.choppy * this.read(this.now.x, a, b);
      const dz = this.choppy * this.read(this.now.z, a, b);
      a = x - dx;
      b = z - dz;
    }
    return [a, b];
  }
  height(x: number, z: number): number {
    const [a, b] = this.home(x, z);
    return this.read(this.now.h, a, b);
  }
  /** The surface water's velocity there. */
  velocity(x: number, z: number): [number, number, number] {
    const [a, b] = this.home(x, z);
    const rate = (f: "h" | "x" | "z"): number => (this.read(this.now[f], a, b) - this.read(this.last[f], a, b)) / this.gap;
    return [this.choppy * rate("x"), rate("h"), this.choppy * rate("z")];
  }
  /** The heights' variance, for checking against the spectrum. */
  variance(): number {
    return this.now.h.reduce((s, h) => s + h * h, 0) / this.now.h.length;
  }
}

/** One wave's size and phase at time t: h₀(k) e^{iωt} + h₀(−k)* e^{−iωt}, so that the surface comes out real. */
export function wave(h0: Float32Array, u: number, v: number, t: number, dk: number): [number, number] {
  const at = (a: number, b: number): number => (((b + SIZE) % SIZE) * SIZE + ((a + SIZE) % SIZE)) * 2;
  const p = at(u, v);
  const m = at(-u, -v);
  const w = Math.sqrt(G * Math.hypot(u, v) * dk) * t;
  const c = Math.cos(w);
  const s = Math.sin(w);
  return [h0[p]! * c - h0[p + 1]! * s + h0[m]! * c - h0[m + 1]! * s, h0[p]! * s + h0[p + 1]! * c - h0[m]! * s - h0[m + 1]! * c];
}
