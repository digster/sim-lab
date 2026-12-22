// Metals from cold to melting: how stiff, how strong, and what colour.
//
// Steel's strength is that used for buildings on fire (EN 1993-1-2, table
// 3.1): whole to 400 °C, a fifth of it left at 700. Its stiffness is the
// spring in it, as found by making hot bars ring, which falls much more
// gently: about half is left at red heat. (The fire tables have it lower,
// because they count in how the metal creeps.) Other metals are given the same curves, squeezed to their own melting
// points, which is right to within a few tens of degrees.

import { clamp, type Rgb } from "./kit.ts";

export interface Metal {
  name: string;
  /** Stiffness (Pa), strength (Pa), and how much each unit of stretch adds to it (Pa): half stays with either direction. */
  young: number;
  yield: number;
  hardening: number;
  /** °C, kg/m³, J/(kg K), W/(m K). */
  melts: number;
  density: number;
  heat: number;
  conducts: number;
}
export const METALS: readonly Metal[] = [
  { name: "Mild steel", young: 210e9, yield: 250e6, hardening: 1.6e9, melts: 1500, density: 7850, heat: 600, conducts: 45 },
  { name: "Spring steel", young: 210e9, yield: 1300e6, hardening: 2.5e9, melts: 1450, density: 7850, heat: 600, conducts: 38 },
  { name: "Aluminium", young: 70e9, yield: 240e6, hardening: 0.7e9, melts: 650, density: 2700, heat: 950, conducts: 200 },
  { name: "Copper", young: 120e9, yield: 70e6, hardening: 1.0e9, melts: 1085, density: 8960, heat: 400, conducts: 390 },
];
export const metal = (name: string): Metal => METALS.find((m) => m.name === name) ?? METALS[0]!;

const STRONG = [1, 1, 1, 1, 1, 0.78, 0.47, 0.23, 0.11, 0.06, 0.04, 0.02, 0.01, 0.005, 0.002, 0.001];
const STIFF = [1, 0.98, 0.95, 0.91, 0.86, 0.81, 0.74, 0.66, 0.58, 0.52, 0.47, 0.42, 0.37, 0.3, 0.2, 0.05];
function read(table: number[], t: number, melts: number): number {
  const at = clamp(((t - 20) / (melts - 20)) * 14.8, 0, table.length - 1.001);
  const i = Math.floor(at);
  return table[i]! + (table[i + 1]! - table[i]!) * (at - i);
}
/** Share of the cold strength, and of the cold stiffness, left at a temperature. */
export const strong = (t: number, m: Metal): number => read(STRONG, t, m.melts);
export const stiff = (t: number, m: Metal): number => read(STIFF, t, m.melts);

/** The colour of hot metal, as a smith would name it, from the first red in a dark shop. */
const GLOW: [number, Rgb][] = [
  [20, [104, 110, 120]],
  [420, [96, 98, 106]],
  [560, [92, 40, 38]],
  [700, [150, 28, 20]],
  [820, [204, 48, 22]],
  [950, [238, 92, 26]],
  [1080, [250, 146, 40]],
  [1200, [255, 198, 84]],
  [1330, [255, 236, 168]],
  [1500, [255, 252, 236]],
];
export function glow(t: number): Rgb {
  for (let i = 1; i < GLOW.length; i++) {
    const [b, cb] = GLOW[i]!;
    if (t > b) continue;
    const [a, ca] = GLOW[i - 1]!;
    const s = clamp((t - a) / (b - a), 0, 1);
    return [0, 1, 2].map((k) => ca[k]! + (cb[k]! - ca[k]!) * s) as Rgb;
  }
  return GLOW[GLOW.length - 1]![1];
}
