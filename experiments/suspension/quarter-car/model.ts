// The passive quarter car: a spring and a fixed damper between body and
// wheel. Its two resonances set what a passive damper can do: the body
// bounces on the suspension spring near 1.2 Hz, the wheel hops on the tyre
// near 12 Hz, and between them the body is well isolated. More damping
// holds both resonances down but passes more of the road through between
// them; less damping isolates better there but lets both ring. The damping
// ratio is that trade.

import type { Params } from "../shared/constants.ts";
import { corner, passive } from "../shared/quarter.ts";
import type { Entry } from "../shared/sketch.ts";

export function make(params: Params = {}): Entry[] {
  const frequency = typeof params.frequency === "number" ? params.frequency : 1.2;
  const ratio = typeof params.damping === "number" ? params.damping : 0.3;
  const p = corner(frequency, ratio);
  return [{ name: `passive, ζ ${ratio.toFixed(2)}`, colour: "#7aa2f7", corner: p, damper: passive(p.c), linear: true }];
}
