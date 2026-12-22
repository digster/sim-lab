// Light and thin layers, worked out exactly: a matrix for every layer (Abelès,
// 1950), complex refractive indices, both polarisations. The shaders of this
// experiment do the same in GLSL (../shared/stack.glsl).

export type Complex = [number, number];
const mul = (a: Complex, b: Complex): Complex => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const add = (a: Complex, b: Complex): Complex => [a[0] + b[0], a[1] + b[1]];
const div = (a: Complex, b: Complex): Complex => {
  const d = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
};
const root = (a: Complex): Complex => {
  const r = Math.hypot(a[0], a[1]);
  const s: Complex = [Math.sqrt(Math.max(0, 0.5 * (r + a[0]))), Math.sqrt(Math.max(0, 0.5 * (r - a[0])))];
  return a[1] < 0 ? [s[0], -s[1]] : s;
};
/** A layer: refractive index (the second number is what it soaks up) and thickness in nanometres. */
export interface Layer {
  n: Complex;
  d: number;
}
/** What part of light of one wavelength a pile of layers sends back, and what part gets into the ground below. `cosine` in air above. */
export function pile(layers: Layer[], ground: Complex, wave: number, cosine: number): { back: number; through: number } {
  const sine2 = 1 - cosine * cosine;
  let back = 0;
  let through = 0;
  for (const flat of [false, true]) {
    const slant = (n: Complex): { steep: Complex; eta: Complex } => {
      const nn = mul(n, n);
      const steep = root([nn[0] - sine2, nn[1]]);
      return { steep, eta: flat ? div(nn, steep) : steep };
    };
    const below = slant(ground);
    let field: Complex = [1, 0];
    let partner: Complex = below.eta;
    for (let i = layers.length - 1; i >= 0; i--) {
      const { steep, eta } = slant(layers[i]!.n);
      const k = (2 * Math.PI * layers[i]!.d) / wave;
      const [x, y] = [k * steep[0], Math.min(k * steep[1], 20)];
      const c: Complex = [Math.cos(x) * Math.cosh(y), -Math.sin(x) * Math.sinh(y)];
      const s: Complex = [Math.sin(x) * Math.cosh(y), Math.cos(x) * Math.sinh(y)];
      // Minus i times the sine: with this sign a layer soaks light up; with the other it would make some.
      const is: Complex = [s[1], -s[0]];
      const f = add(mul(c, field), mul(div(is, eta), partner));
      partner = add(mul(mul(is, eta), field), mul(c, partner));
      field = f;
    }
    const eta = flat ? 1 / cosine : cosine;
    const a: Complex = [eta * field[0], eta * field[1]];
    const sum = add(a, partner);
    const r = div([a[0] - partner[0], a[1] - partner[1]], sum);
    back += 0.5 * (r[0] * r[0] + r[1] * r[1]);
    through += (0.5 * 4 * eta * below.eta[0]) / (sum[0] * sum[0] + sum[1] * sum[1]);
  }
  return { back, through };
}

// ---- What the eye makes of it
const lobe = (l: number, at: number, below: number, above: number): number => Math.exp(-0.5 * ((l - at) / (l < at ? below : above)) ** 2);
/** Linear red, green and blue of light of one wavelength (Wyman, Sloan and Shirley's fit to the eye, 2013). */
export function colourOf(l: number): [number, number, number] {
  const x = 1.056 * lobe(l, 599.8, 37.9, 31) + 0.362 * lobe(l, 442, 16, 26.7) - 0.065 * lobe(l, 501.1, 20.4, 26.2);
  const y = 0.821 * lobe(l, 568.8, 46.9, 40.5) + 0.286 * lobe(l, 530.9, 16.3, 31.1);
  const z = 1.217 * lobe(l, 437, 11.8, 36) + 0.681 * lobe(l, 459, 26, 13.8);
  return [3.2406 * x - 1.5372 * y - 0.4986 * z, -0.9689 * x + 1.8758 * y + 0.0415 * z, 0.0557 * x - 0.204 * y + 1.057 * z];
}
const WHITE = ((): [number, number, number] => {
  const s: [number, number, number] = [0, 0, 0];
  for (let l = 380; l <= 720; l += 5) colourOf(l).forEach((v, c) => (s[c] = s[c]! + v));
  return s;
})();
/** The colour of something that sends back the part `f` of every wavelength of white light. */
export function seen(f: (wave: number) => number): [number, number, number] {
  const s: [number, number, number] = [0, 0, 0];
  for (let l = 380; l <= 720; l += 5) {
    const r = f(l);
    colourOf(l).forEach((v, c) => (s[c] = s[c]! + r * v));
  }
  return s.map((v, c) => v / WHITE[c]!) as [number, number, number];
}
/** Linear light to a colour of the screen, 0 to 255, paled where the screen has no such colour. */
export function onScreen(rgb: readonly number[], times = 1): [number, number, number] {
  const low = Math.min(...rgb) * times;
  return rgb.map((v) => {
    const q = Math.min(1, Math.max(0, v * times - (low < 0 ? low * 0.9 : 0)));
    return 255 * (q <= 0.0031308 ? 12.92 * q : 1.055 * q ** (1 / 2.4) - 0.055);
  }) as [number, number, number];
}
