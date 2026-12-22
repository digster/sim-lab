// What is being broken: a panel held in a frame, made of glass, concrete,
// wood or reinforced concrete, and the ball fired at it.
//
// Real glass is stiff: sound crosses it at 5 km/s, and following that wave
// takes steps of a microsecond. The panels here are softened, so that sound
// crosses them at `wave` metres a second and a step can be a tenth of a
// millisecond; each keeps its own density, its strength relative to its
// stiffness (`strain`, how far it stretches before it cracks) and its grain.

import { num, type Params, type Rgb } from "./kit.ts";

export interface Material {
  name: string;
  /** Panel thickness (m) and density (kg/m³). */
  thickness: number;
  density: number;
  /** Speed of sound (m/s): stiffness E = density × wave². */
  wave: number;
  /** Stretch at which it cracks, pulled along the grain and across it. */
  strain: number;
  across: number;
  /** Energy to make a square metre of crack (J/m²), softened like the rest. */
  toughness: number;
  /** Roughly how many pieces the panel is cut into. */
  cells: number;
  /** How much longer than wide its pieces are, along x (the grain). */
  grain: number;
  /** Steel bars inside. */
  bars: boolean;
  bounce: number;
  colour: Rgb;
  inside: Rgb;
  alpha: number;
  gloss: number;
}

export const MATERIALS: Record<string, Material> = {
  Glass: { name: "Glass", thickness: 0.02, density: 2500, wave: 260, strain: 0.0017, across: 0.0017, toughness: 1500, cells: 260, grain: 1, bars: false, bounce: 0.15, colour: [0.62, 0.86, 0.88], inside: [0.45, 0.8, 0.8], alpha: 0.42, gloss: 1 },
  Concrete: { name: "Concrete", thickness: 0.12, density: 2300, wave: 160, strain: 0.012, across: 0.012, toughness: 2600, cells: 220, grain: 1, bars: false, bounce: 0.05, colour: [0.62, 0.61, 0.58], inside: [0.74, 0.72, 0.68], alpha: 1, gloss: 0.05 },
  Wood: { name: "Wood", thickness: 0.06, density: 700, wave: 200, strain: 0.07, across: 0.012, toughness: 2600, cells: 200, grain: 6, bars: false, bounce: 0.1, colour: [0.62, 0.42, 0.25], inside: [0.83, 0.66, 0.44], alpha: 1, gloss: 0.12 },
  "Reinforced concrete": { name: "Reinforced concrete", thickness: 0.12, density: 2300, wave: 160, strain: 0.012, across: 0.012, toughness: 2600, cells: 220, grain: 1, bars: true, bounce: 0.05, colour: [0.58, 0.58, 0.57], inside: [0.74, 0.72, 0.68], alpha: 1, gloss: 0.05 },
};

/** The panel: its width and height, and the height of its middle above the floor. */
export const WIDTH = 2.2;
export const HEIGHT = 1.6;
export const MIDDLE = 1.02;

/** Steel bars: where they run (x of the upright ones, y of the level ones, from the panel's middle), and the force at which one yields and the stretch at which it snaps. */
export const BARS_X = [-0.75, -0.25, 0.25, 0.75];
export const BARS_Y = [-0.5, 0, 0.5];
export const BAR = { stiffness: 6e5, yield: 9000, snap: 0.35, radius: 0.012 };

export interface Setup {
  material: Material;
  mass: number;
  radius: number;
  speed: number;
}

export function setup(params: Params): Setup {
  const mass = num(params, "mass", 8);
  return {
    material: MATERIALS[String(params.material)] ?? MATERIALS.Glass!,
    mass,
    // An iron-coloured ball that grows with its mass, but is never smaller than a fist.
    radius: Math.max(0.07, 0.055 * Math.cbrt(mass)),
    speed: num(params, "speed", 25),
  };
}
