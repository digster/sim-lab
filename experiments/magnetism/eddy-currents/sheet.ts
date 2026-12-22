// A metal sheet sliding under magnets: the currents that swirl in it, and the
// two forces they make.
//
// The sheet sees the magnets' field B₀ come and go, and currents flow that
// make a field of their own. Write the current as loops round the hills of a
// height map ψ (its contours are the paths of the current). For a thin sheet
// everything separates into ripples: for a ripple of the field with
// wavenumbers (k_x, k_y), k² = k_x² + k_y²,
//
//   ψ = −i k_x v S B₀ / (k² (1 + i k_x v μ₀ S / 2k)),
//
// where v is the speed along x and S the sheet's conductance (conductivity ×
// thickness). The 1 is Ohm's law; the other term is the currents' own field,
// which matters at speed w = 2 / (μ₀ S). Below w the swirls trail behind the
// magnet and drag; above it they grow into a mirror image of the magnet,
// which hardly drags but pushes it up. One formula gives the eddy-current
// brake and the maglev train.

import { MU0 } from "../shared/units.ts";

/** Points along each side of the patch of sheet looked at, and its size (m). */
export const N = 128;
export const PATCH = 0.4;

export interface Magnet2 {
  x: number;
  y: number;
  /** Half sizes along and across, and the field at its face (T), its sign the pole that faces the sheet. */
  a: number;
  b: number;
  field: number;
}

/** In-place FFT of n × n complex numbers (e^{−i}, or e^{+i} and 1/n² for `back`). */
export function fft(re: Float64Array, im: Float64Array, n: number, back: boolean): void {
  const sign = back ? 1 : -1;
  const run = (start: number, step: number): void => {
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
      for (let k = 0; k < half; k++) {
        const c = Math.cos((2 * Math.PI * k) / len);
        const s = sign * Math.sin((2 * Math.PI * k) / len);
        for (let i = k; i < n; i += len) {
          const a = start + i * step;
          const b = a + half * step;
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
  for (let j = 0; j < n; j++) run(j * n, 1);
  for (let i = 0; i < n; i++) run(i, n);
  if (back) for (let i = 0; i < n * n; i++) {
    re[i] = re[i]! / (n * n);
    im[i] = im[i]! / (n * n);
  }
}

export class Sheet {
  /** The magnets' field at the sheet (T), the current map ψ (A) and the currents' own field (T). */
  readonly b0 = new Float64Array(N * N);
  readonly psi = new Float64Array(N * N);
  readonly own = new Float64Array(N * N);
  private fr = new Float64Array(N * N);
  private fi = new Float64Array(N * N);
  private k: Float64Array;

  constructor() {
    this.k = Float64Array.from({ length: N }, (_, i) => ((i < N / 2 ? i : i - N) * 2 * Math.PI) / PATCH);
  }

  /** The magnets' field at a height above the sheet: sharp-edged at the face, and smoothed as e^{−kh} on its way down. */
  place(magnets: Magnet2[], height: number): void {
    const { fr, fi, b0, k } = this;
    const edge = PATCH / N;
    const side = (d: number, half: number): number => Math.max(0, Math.min(1, (half - Math.abs(d)) / edge + 0.5));
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const x = ((i + 0.5) / N - 0.5) * PATCH;
        const y = ((j + 0.5) / N - 0.5) * PATCH;
        fr[j * N + i] = magnets.reduce((s, m) => s + m.field * side(x - m.x, m.a) * side(y - m.y, m.b), 0);
      }
    }
    fi.fill(0);
    fft(fr, fi, N, false);
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        // A magnet's stray field returns round its sides, so none of it is an even push everywhere.
        const q = Math.hypot(k[i]!, k[j]!);
        const w = q === 0 ? 0 : Math.exp(-q * height);
        fr[j * N + i] = fr[j * N + i]! * w;
        fi[j * N + i] = fi[j * N + i]! * w;
      }
    }
    const [r, m] = [fr.slice(), fi.slice()];
    fft(r, m, N, true);
    b0.set(r);
  }

  /** Works out the currents at speed v; returns the drag (N, against the motion) and the lift (N) on the magnets. */
  run(v: number, conductance: number): { drag: number; lift: number; power: number } {
    const { fr, fi, k, psi, own } = this;
    const pr = new Float64Array(N * N);
    const pi = new Float64Array(N * N);
    const or = new Float64Array(N * N);
    const oi = new Float64Array(N * N);
    let drag = 0;
    let lift = 0;
    // Parseval: a sum over ripples is the integral over the patch.
    const area = (PATCH * PATCH) / N ** 4;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const at = j * N + i;
        const kx = i === N / 2 ? 0 : k[i]!;
        const q = Math.hypot(kx, k[j]!);
        if (q === 0) continue;
        const r = (kx * v * MU0 * conductance) / (2 * q);
        // ψ = −i g B₀ / (1 + i r) with g = k_x v S / k².
        const g = (kx * v * conductance) / (q * q) / (1 + r * r);
        const br = fr[at]!;
        const bi = fi[at]!;
        // −i (1 − i r) = −r − i
        const ar = -r * g;
        const ai = -g;
        pr[at] = ar * br - ai * bi;
        pi[at] = ar * bi + ai * br;
        const h = (MU0 * q) / 2;
        or[at] = pr[at]! * h;
        oi[at] = pi[at]! * h;
        const b2 = br * br + bi * bi;
        // Force on the magnets along x and up, ripple by ripple: ∫ ψ ∂B₀/∂x and ∫ ψ ∂B₀/∂z.
        drag += kx * g * b2 * area;
        lift += q * r * g * b2 * area;
      }
    }
    fft(pr, pi, N, true);
    fft(or, oi, N, true);
    psi.set(pr);
    own.set(or);
    return { drag, lift, power: drag * v };
  }
}
