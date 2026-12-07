// The roads the Suspension experiment drives over, as heights (m) along the
// road (m). Each scene is a profile the car meets at a set speed:
//
//   Bump              a speed bump: a half-sine 7 cm high and 0.9 m long
//   Pothole           a hole 5 cm deep and 0.6 m long, with sharp edges
//   Frequency sweep   a sine road whose wavelength shrinks along it, so
//                     that at the car's speed it shakes the wheel from
//                     0.5 to 20 Hz over 40 s, 1 cm high
//   Rough road        a random road with the spectrum of ISO 8608 class C
//                     (an old, worn road): the sum of many sines, with
//                     heights falling with spatial frequency as n^-2
//
// Profiles are smooth where the real thing is (a tyre rolls over a sharp
// edge as over a rounded one, its contact patch about 0.15 m long: the
// pothole's edges are blended over that length).

/** A seeded random generator (mulberry32), so the rough road is the same every run. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SCENES = ["Bump", "Pothole", "Frequency sweep", "Rough road"];

/** A road: its height at a distance, where the interesting part starts, and how long the scene runs (s) at a speed. */
export interface Road {
  name: string;
  height(x: number): number;
  start: number;
  duration(speed: number): number;
}

/** A smooth step from 0 to 1 over [a, b]. */
function smooth(x: number, a: number, b: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function bump(): Road {
  const at = 10;
  const length = 0.9;
  return {
    name: "Bump",
    height: (x) => (x > at && x < at + length ? 0.07 * Math.sin((Math.PI * (x - at)) / length) : 0),
    start: at,
    duration: (v) => (at + 25) / v,
  };
}

export function pothole(): Road {
  const at = 10;
  const length = 0.6;
  const edge = 0.15;
  return {
    name: "Pothole",
    height: (x) => -0.05 * smooth(x, at, at + edge) * (1 - smooth(x, at + length - edge, at + length)),
    start: at,
    duration: (v) => (at + 25) / v,
  };
}

/** Sweep: frequency f(t) = f0 (f1/f0)^(t/T) at the car's speed v, so the road's phase at x is 2π ∫ f dt with t = (x − start) / v. */
export function sweep(speed: number, f0 = 0.5, f1 = 20, period = 40): Road {
  const at = 5;
  const k = Math.log(f1 / f0) / period;
  return {
    name: "Frequency sweep",
    height: (x) => {
      const t = (x - at) / speed;
      if (t <= 0 || t >= period) return 0;
      const phase = ((2 * Math.PI * f0) / k) * (Math.exp(k * t) - 1);
      // Faded in and out over a second.
      return 0.01 * Math.sin(phase) * smooth(t, 0, 1) * (1 - smooth(t, period - 1, period));
    },
    start: at,
    duration: () => at / speed + period + 1,
  };
}

/** The frequency (Hz) the sweep shakes the wheel at, a time after the car reaches its start. */
export function sweepFrequency(t: number, f0 = 0.5, f1 = 20, period = 40): number {
  return f0 * (f1 / f0) ** Math.min(1, Math.max(0, t / period));
}

/**
 * ISO 8608 class C: displacement spectral density Gd(n) = Gd(n0) (n / n0)^-2
 * with Gd(n0) = 256e-6 m³ at n0 = 0.1 cycles/m, from 0.011 to 2.83
 * cycles/m (wavelengths from 90 m to 0.35 m), as 300 sines of random phase.
 */
export function rough(seed = 7): Road {
  const random = mulberry32(seed);
  const parts = 300;
  const n0 = 0.1;
  const g0 = 256e-6;
  const low = 0.011;
  const high = 2.83;
  const waves: [number, number, number][] = [];
  for (let i = 0; i < parts; i++) {
    // Spatial frequencies spaced evenly on a log scale.
    const a = low * (high / low) ** (i / parts);
    const b = low * (high / low) ** ((i + 1) / parts);
    const n = Math.sqrt(a * b);
    const amplitude = Math.sqrt(2 * g0 * (n / n0) ** -2 * (b - a));
    waves.push([2 * Math.PI * n, amplitude, 2 * Math.PI * random()]);
  }
  const at = 5;
  return {
    name: "Rough road",
    height: (x) => {
      if (x < at) return 0;
      let h = 0;
      for (const [k, amp, phase] of waves) h += amp * Math.sin(k * x + phase);
      return h * smooth(x, at, at + 10);
    },
    start: at,
    duration: () => 30,
  };
}

export function roadFor(scene: unknown, speed: number): Road {
  switch (scene) {
    case "Pothole":
      return pothole();
    case "Frequency sweep":
      return sweep(speed);
    case "Rough road":
      return rough();
    default:
      return bump();
  }
}
