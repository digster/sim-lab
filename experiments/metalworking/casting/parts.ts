// Things to cast, drawn on the mould's squares: the part, a feeder (a
// reservoir of extra metal, sawn off afterwards) and chills.

import { CHILL, H, METAL, SAND, W } from "./mould.ts";

export interface Pattern {
  kind: Uint8Array;
  /** 1 where the metal is the feeder's, not the part's. */
  feeder: Uint8Array;
}
export function blank(): Pattern {
  return { kind: new Uint8Array(W * H), feeder: new Uint8Array(W * H) };
}
type Paint = (x0: number, y0: number, x1: number, y1: number) => void;
/** A part: how to draw it, its feeder, and its chill. */
interface Part {
  part(box: Paint, disc: (x: number, y: number, r: number) => void): void;
  feeder(box: Paint): void;
  chill(box: Paint): void;
}
export const PARTS: Record<string, Part> = {
  "Plate with a boss": {
    part(box) {
      box(18, 34, 126, 42);
      box(60, 20, 84, 42);
    },
    feeder(box) {
      // A neck wide enough not to freeze shut before the boss has.
      box(62, 42, 82, 46);
      box(58, 46, 86, 80);
    },
    chill(box) {
      box(58, 11, 86, 20);
    },
  },
  "Bracket": {
    part(box) {
      box(34, 12, 48, 66);
      box(34, 12, 112, 24);
    },
    feeder(box) {
      // Beside the corner, which is what freezes last, and taller than the part, or the part would feed it.
      box(12, 24, 34, 80);
      box(26, 12, 34, 30);
    },
    chill(box) {
      box(30, 3, 54, 12);
    },
  },
  "Stepped bar": {
    part(box) {
      box(14, 24, 44, 30);
      box(44, 24, 74, 36);
      box(74, 24, 104, 44);
    },
    feeder(box) {
      box(76, 44, 102, 80);
    },
    chill(box) {
      box(40, 14, 72, 24);
    },
  },
  "Wheel": {
    part(box, disc) {
      box(24, 28, 120, 35);
      box(14, 18, 30, 46);
      box(114, 18, 130, 46);
      disc(72, 32, 12);
    },
    feeder(box) {
      box(61, 40, 83, 80);
      box(14, 46, 30, 66);
      box(114, 46, 130, 66);
    },
    chill(box) {
      box(60, 12, 84, 21);
    },
  },
  "Your own": { part() {}, feeder() {}, chill() {} },
};

export function pattern(name: string, feeder: boolean, chill: boolean): Pattern {
  const p = blank();
  const part = PARTS[name] ?? PARTS["Plate with a boss"]!;
  const box = (what: number, spare: boolean): Paint => (x0, y0, x1, y1) => {
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = y * W + x;
        if (spare && p.kind[i] === METAL) continue; // the part's own metal stays the part's
        if (what === CHILL && p.kind[i] !== SAND) continue;
        p.kind[i] = what;
        if (spare) p.feeder[i] = 1;
      }
    }
  };
  part.part(box(METAL, false), (cx, cy, r) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < r) p.kind[y * W + x] = METAL;
  });
  if (feeder) part.feeder(box(METAL, true));
  if (chill) part.chill(box(CHILL, false));
  return p;
}

/** The place in the part, and in the feeder, furthest from any sand: where each will be hot longest. */
export function thickest(p: Pattern, spare: boolean): number {
  const far = new Int16Array(W * H).fill(-1);
  const queue: number[] = [];
  for (let i = 0; i < far.length; i++) {
    if (p.kind[i] !== METAL) {
      far[i] = 0;
      queue.push(i);
    }
  }
  let best = -1;
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head]!;
    const x = i % W;
    for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
      if (j < 0 || j >= far.length || far[j] !== -1) continue;
      far[j] = far[i]! + 1;
      queue.push(j);
      if (p.feeder[j] === (spare ? 1 : 0) && (best < 0 || far[j]! >= far[best]!)) best = j;
    }
  }
  return best;
}
