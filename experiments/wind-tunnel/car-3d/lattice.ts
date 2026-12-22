// The lattice: 19 ways a little of the air can move in one step (D3Q19),
// their weights, and how the state of a cell is kept.
//
// Lattice Boltzmann keeps 19 populations a cell. Here they are kept as ten
// numbers instead: the density, the velocity, and the six parts of the
// stress that is out of equilibrium. Each population is worked out from them
// when it is wanted,
//
//   f_i = w_i [ρ (1 + 3 c·u + 4.5 (c·u)² − 1.5 u²) + 4.5 (c c − δ/3) : Π],
//
// the regularised model (Latt and Chopard, 2006), which also throws away
// the noise that makes the plain method blow up when the air is thin. Ten
// numbers fit in three textures, and three is what Apple's graphics chips
// can draw into at once in 32-bit floats; nineteen would need five.

export const C19: readonly (readonly [number, number, number])[] = [
  [0, 0, 0],
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
  [1, 1, 0], [-1, -1, 0], [1, -1, 0], [-1, 1, 0],
  [1, 0, 1], [-1, 0, -1], [1, 0, -1], [-1, 0, 1],
  [0, 1, 1], [0, -1, -1], [0, 1, -1], [0, -1, 1],
];
export const W19 = C19.map(([x, y, z]) => [1 / 3, 1 / 18, 1 / 36][Math.abs(x) + Math.abs(y) + Math.abs(z)]!);

/** A cell: density, velocity, and Π as xx, yy, zz, xy, xz, yz. */
export type Cell = [number, number, number, number, number, number, number, number, number, number];

/** Population i of a cell. The shader's `population` is this, in GLSL. */
export function population(i: number, s: Cell): number {
  const [x, y, z] = C19[i]!;
  const [rho, u, v, w, xx, yy, zz, xy, xz, yz] = s;
  const cu = x * u + y * v + z * w;
  const stress = x * x * xx + y * y * yy + z * z * zz + 2 * (x * y * xy + x * z * xz + y * z * yz) - (xx + yy + zz) / 3;
  return W19[i]! * (rho * (1 + 3 * cu + 4.5 * cu * cu - 1.5 * (u * u + v * v + w * w)) + 4.5 * stress);
}

/** The state 19 populations add up to. */
export function moments(f: number[]): Cell {
  let rho = 0;
  const j = [0, 0, 0];
  const p = [0, 0, 0, 0, 0, 0];
  f.forEach((v, i) => {
    const [x, y, z] = C19[i]!;
    rho += v;
    j[0] = j[0]! + v * x;
    j[1] = j[1]! + v * y;
    j[2] = j[2]! + v * z;
    [x * x, y * y, z * z, x * y, x * z, y * z].forEach((c, k) => {
      p[k] = p[k]! + v * c;
    });
  });
  const [u, v, w] = j.map((q) => q / rho) as [number, number, number];
  return [rho, u, v, w, p[0]! - rho * (u * u + 1 / 3), p[1]! - rho * (v * v + 1 / 3), p[2]! - rho * (w * w + 1 / 3), p[3]! - rho * u * v, p[4]! - rho * u * w, p[5]! - rho * v * w];
}

/** The tunnel at each fineness: cells along the wind, up and across, and how the slices across are tiled into a texture. */
export const SIZES: Record<string, { n: [number, number, number]; tiles: [number, number] }> = {
  Coarse: { n: [108, 36, 48], tiles: [8, 6] },
  Medium: { n: [162, 54, 72], tiles: [9, 8] },
  Fine: { n: [216, 72, 96], tiles: [12, 8] },
};
/** The wind, in cells a step (the lattice's speed of sound is 0.577). */
export const WIND = 0.1;
