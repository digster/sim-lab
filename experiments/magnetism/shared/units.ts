// Numbers of nature that several of these need (SI).

/** The magnetic constant (H/m). */
export const MU0 = 4e-7 * Math.PI;
/** How well metals conduct (S/m), and their densities (kg/m³). */
export const METALS: Record<string, { sigma: number; density: number; colour: [number, number, number] }> = {
  Copper: { sigma: 5.96e7, density: 8960, colour: [0.8, 0.48, 0.3] },
  Aluminium: { sigma: 3.5e7, density: 2700, colour: [0.72, 0.75, 0.8] },
  Brass: { sigma: 1.6e7, density: 8500, colour: [0.8, 0.67, 0.32] },
  Steel: { sigma: 1.4e6, density: 7900, colour: [0.5, 0.52, 0.56] },
  Plastic: { sigma: 0, density: 1200, colour: [0.35, 0.42, 0.5] },
};
