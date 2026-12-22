// Pigments as whole spectra, from violet (400 nm) to red (700 nm) in steps of
// 10, and four ways of mixing them.
//
// What a thick layer of paint reflects depends only on the ratio of what it
// soaks up (K) to what it scatters back (S), for each wavelength by itself
// (Kubelka and Munk, 1931). And in a mixture the Ks add up, and the Ss.

export const FROM = 400;
export const STEP = 10;
export const BANDS = 31;
export type Spectrum = Float64Array<ArrayBuffer>;
export type Rgb = [number, number, number];
export const wave = (i: number): number => FROM + i * STEP;

export interface Pigment {
  name: string;
  /** What a thick layer reflects, and how strongly it scatters compared with white. */
  reflects: Spectrum;
  scatters: number;
}
const rise = (l: number, at: number, w: number): number => 1 / (1 + Math.exp(-(l - at) / w));
const hump = (l: number, at: number, w: number): number => Math.exp(-0.5 * ((l - at) / w) ** 2);
const make = (name: string, scatters: number, f: (l: number) => number): Pigment => ({ name, scatters, reflects: Float64Array.from({ length: BANDS }, (_, i) => Math.min(0.98, Math.max(0.01, f(wave(i))))) });
/** Drawn after the shapes of measured curves, with a few smooth steps and humps each; not measured themselves. */
export const PIGMENTS: Pigment[] = [
  make("Titanium white", 1, (l) => 0.95 * rise(l, 405, 5)),
  make("Cadmium yellow", 0.7, (l) => 0.05 + 0.86 * rise(l, 507, 9)),
  make("Cadmium red", 0.55, (l) => 0.04 + 0.8 * rise(l, 598, 9)),
  make("Quinacridone rose", 0.2, (l) => 0.04 + 0.3 * hump(l, 425, 30) + 0.78 * rise(l, 605, 11)),
  make("Ultramarine", 0.16, (l) => 0.02 + 0.42 * hump(l, 448, 27) + 0.3 * rise(l, 705, 12)),
  make("Phthalo blue", 0.12, (l) => 0.015 + 0.28 * hump(l, 472, 25)),
  make("Phthalo green", 0.12, (l) => 0.015 + 0.3 * hump(l, 506, 24)),
  make("Burnt umber", 0.3, (l) => 0.035 + 0.13 * rise(l, 590, 28)),
  make("Bone black", 0.25, () => 0.03),
];

// ---- From light to a colour on the screen
/** The eye's three curves (Wyman, Sloan and Shirley's fits, 2013). */
const lobe = (l: number, at: number, left: number, right: number): number => Math.exp(-0.5 * ((l - at) * (l < at ? left : right)) ** 2);
export function eye(l: number): [number, number, number] {
  return [
    0.362 * lobe(l, 442, 0.0624, 0.0374) + 1.056 * lobe(l, 599.8, 0.0264, 0.0323) - 0.065 * lobe(l, 501.1, 0.049, 0.0382),
    0.821 * lobe(l, 568.8, 0.0213, 0.0247) + 0.286 * lobe(l, 530.9, 0.0613, 0.0322),
    1.217 * lobe(l, 437, 0.0845, 0.0278) + 0.681 * lobe(l, 459, 0.0385, 0.0725),
  ];
}
/** Daylight (D65), every 10 nm. */
const DAY = [82.75, 91.49, 93.43, 86.68, 104.86, 117.01, 117.81, 114.86, 115.92, 108.81, 109.35, 107.8, 104.79, 107.69, 104.41, 104.05, 100, 96.33, 95.79, 88.69, 90.01, 89.6, 87.7, 83.29, 83.7, 80.03, 80.21, 82.28, 78.28, 69.72, 71.61];
/** For every wavelength, what it adds to linear red, green and blue when a thing reflects all of it. */
const TO_RGB: Rgb[] = (() => {
  const xyz = DAY.map((d, i) => eye(wave(i)).map((v) => v * d) as Rgb);
  const y = xyz.reduce((s, v) => s + v[1], 0);
  const rgb = xyz.map(([X, Y, Z]): Rgb => [(3.2406 * X - 1.5372 * Y - 0.4986 * Z) / y, (-0.9689 * X + 1.8758 * Y + 0.0415 * Z) / y, (0.0557 * X - 0.204 * Y + 1.057 * Z) / y]);
  // Bands this wide leave white not quite white; scale so that it is.
  const white = [0, 1, 2].map((c) => rgb.reduce((s, v) => s + v[c]!, 0));
  return rgb.map((v) => v.map((q, c) => q / white[c]!) as Rgb);
})();
/** Linear light, red, green and blue; colours the screen cannot show are cut off. */
export function seen(s: ArrayLike<number>): Rgb {
  const out: Rgb = [0, 0, 0];
  for (let i = 0; i < BANDS; i++) for (let c = 0; c < 3; c++) out[c] = out[c]! + s[i]! * TO_RGB[i]![c]!;
  return out.map((v) => Math.min(1, Math.max(0, v))) as Rgb;
}
export const onScreen = (v: number): number => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

// ---- Kubelka and Munk
export const ratio = (r: number): number => ((1 - r) * (1 - r)) / (2 * r);
export const thick = (ks: number): number => 1 + ks - Math.sqrt(ks * ks + 2 * ks);
/** Paint as paint: Ks and Ss added, wavelength by wavelength. `t` is the share of the second. */
export function asPaint(a: Pigment, b: Pigment, t: number): Spectrum {
  const out = new Float64Array(BANDS);
  const [sa, sb] = [(1 - t) * a.scatters, t * b.scatters];
  for (let i = 0; i < BANDS; i++) out[i] = thick((sa * ratio(a.reflects[i]!) + sb * ratio(b.reflects[i]!)) / (sa + sb));
  return out;
}
/** The same with three numbers for a colour instead of thirty-one, as games and paint programs do. */
export function asPaintOfThree(a: Pigment, b: Pigment, t: number): Rgb {
  const [ra, rb] = [seen(a.reflects), seen(b.reflects)];
  const [sa, sb] = [(1 - t) * a.scatters, t * b.scatters];
  return ra.map((v, c) => thick((sa * ratio(Math.max(v, 0.004)) + sb * ratio(Math.max(rb[c]!, 0.004))) / (sa + sb))) as Rgb;
}
/** As dots too small to tell apart, or two lamps on one wall: light averaged. */
export function asLight(a: Pigment, b: Pigment, t: number): Rgb {
  const [ra, rb] = [seen(a.reflects), seen(b.reflects)];
  return ra.map((v, c) => v * (1 - t) + rb[c]! * t) as Rgb;
}
/** As two coloured glasses, one behind the other, of thickness 1 - t and t. */
export function asGlass(a: Pigment, b: Pigment, t: number): Spectrum {
  // Taken twice, so that the middle has both glasses whole.
  return Float64Array.from(a.reflects, (v, i) => v ** Math.min(1, 2 * (1 - t)) * b.reflects[i]! ** Math.min(1, 2 * t));
}
/** Hue in degrees (0 red, 60 yellow, 120 green, 240 blue) and how strong it is (0 to 1), of linear light. */
export function hue([r, g, b]: Rgb): { hue: number; strong: number } {
  const [R, G, B] = [onScreen(r), onScreen(g), onScreen(b)];
  const [hi, lo] = [Math.max(R, G, B), Math.min(R, G, B)];
  if (hi - lo < 1e-6) return { hue: 0, strong: 0 };
  const h = hi === R ? ((G - B) / (hi - lo) + 6) % 6 : hi === G ? (B - R) / (hi - lo) + 2 : (R - G) / (hi - lo) + 4;
  return { hue: h * 60, strong: (hi - lo) / hi };
}
