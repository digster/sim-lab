// Skyhook damping (Karnopp, 1974): the ideal damper would hold the body
// still by pushing against its own speed over the ground, as if it hung
// from a damper fixed to the sky, F = csky żs. A real damper sits between
// body and wheel and can only resist their relative speed, F = c (żs − żu).
// A semi-active damper, whose valve can change c quickly between cmin and
// cmax, gets as near as it can: when the force skyhook asks for has the
// sign a damper can give (żs (żs − żu) > 0), it sets c = csky żs / (żs − żu)
// (within its range); otherwise it goes as soft as it can.
//
// The body is held near still around its resonance, without the stiff
// damper's harshness between the resonances. What it does not damp is the
// wheel: around the wheel's hop, with the body still, skyhook asks for
// nothing, and the tyre's grip varies more. Compared here with the passive
// damper of the Quarter Car (ζ 0.3) on the same road.

import type { Params } from "../shared/constants.ts";
import { corner, type Damper, passive } from "../shared/quarter.ts";
import type { Entry } from "../shared/sketch.ts";

export function skyhook(sky: number, least: number, most: number): Damper {
  return (s) => {
    const rel = s.vs - s.vu;
    if (Math.abs(rel) < 1e-9) return 0;
    const c = s.vs * rel > 0 ? Math.min(most, Math.max(least, (sky * s.vs) / rel)) : least;
    return c * rel;
  };
}

export function make(params: Params = {}): Entry[] {
  const frequency = typeof params.frequency === "number" ? params.frequency : 1.2;
  const sky = typeof params.sky === "number" ? params.sky : 1;
  const p = corner(frequency, 0.3);
  const critical = 2 * Math.sqrt(p.ks * p.ms);
  return [
    { name: "passive, ζ 0.30", colour: "rgba(160, 168, 184, 0.9)", corner: p, damper: passive(p.c), linear: true },
    { name: `skyhook, ζsky ${sky.toFixed(2)}`, colour: "#5bd6a0", corner: p, damper: skyhook(sky * critical, 0.1 * critical, 1.5 * critical), linear: false },
  ];
}
