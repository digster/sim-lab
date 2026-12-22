// The bottoms the waves come in over: x runs from the open sea to the beach,
// y along the shore, which repeats.

import { smoothstep } from "../shared/kit.ts";

export const NX = 250;
export const NY = 96;
export const DX = 0.6;
/** Width of the stretch of shore (m), and where the still waterline is on the plain beach. */
export const SHORE = NY * DX;
export const LINE = 104;

const bump = (x: number, y: number, cx: number, cy: number, r: number): number => {
  // Distances along the shore wrap round.
  let dy = Math.abs(y - cy);
  dy = Math.min(dy, SHORE - dy);
  return Math.exp(-(((x - cx) ** 2 + dy * dy) / (r * r)));
};
const along = (y: number, n: number): number => Math.cos((2 * Math.PI * n * y) / SHORE);

/** A beach that shelves gently from 5.5 m deep, with ripples of a few centimetres. */
function beach(x: number, y: number): number {
  const s = x - LINE;
  const deep = s < 0 ? -5.5 * (1 - (1 + s / LINE) ** 1.35) : 0.075 * s + 0.0012 * s * s;
  return deep + 0.05 * along(y, 1) * smoothstep(-40, 0, s) + 0.02 * along(y + 5, 3);
}

export const SHORES: Record<string, (x: number, y: number) => number> = {
  Beach: beach,
  // A ridge offshore with a gap in it, where the water that breaks over it runs back out.
  Sandbar: (x, y) => beach(x, y) + 1.75 * Math.exp(-(((x - 62) / 8) ** 2)) * (1 - 0.95 * bump(0, y, 0, 0.72 * SHORE, 6.5)),
  // A shelf of coral that drops off steeply, with a lagoon behind it.
  Reef: (x, y) => {
    const edge = 52 + 5 * along(y, 1) + 2 * along(y + 9, 2);
    const shelf = -1.15 + 0.12 * Math.sin(x * 1.3) * along(y, 7);
    const b = beach(x, y);
    const on = smoothstep(edge - 7, edge + 3, x) * (1 - smoothstep(edge + 20, edge + 30, x));
    return Math.max(b, b + (shelf - b) * on);
  },
  // Stacks of rock that stand out of the water; waves bend round them.
  Rocks: (x, y) => beach(x, y) + 7.5 * bump(x, y, 60, 14, 3.4) + 6.2 * bump(x, y, 74, 36, 2.8) + 5 * bump(x, y, 50, 46, 2.3) + 3.6 * bump(x, y, 84, 8, 1.7),
};
