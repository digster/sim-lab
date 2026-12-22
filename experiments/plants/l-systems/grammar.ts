// L-systems (Lindenmayer, 1968; Prusinkiewicz and Lindenmayer, "The
// Algorithmic Beauty of Plants", 1990). A plant is a string of letters, and
// growing is rewriting: every letter at once is replaced by the string its
// rule gives. A turtle then reads the result and walks, turning and leaving
// wood behind it; brackets are a branch, "remember this place" and "back".

import { random } from "../shared/kit.ts";

/** What can replace a letter, and how likely each is. */
export type Rules = Record<string, { to: string; chance: number }[]>;
/** Reads "A -> F[+A]A | 0.3: FA". */
export function rules(...lines: string[]): Rules {
  const out: Rules = {};
  for (const line of lines) {
    const [from, all] = line.split("->").map((s) => s.trim()) as [string, string];
    const parts = all.split(" | ").map((p) => {
      const m = /^([\d.]+):\s*(.*)$/.exec(p.trim());
      return m ? { chance: Number(m[1]), to: m[2]!.replace(/\s/g, "") } : { chance: Number.NaN, to: p.replace(/\s/g, "") };
    });
    // Those without a number share what is left.
    const said = parts.reduce((s, p) => s + (Number.isNaN(p.chance) ? 0 : p.chance), 0);
    const silent = parts.filter((p) => Number.isNaN(p.chance)).length;
    out[from] = parts.map((p) => ({ to: p.to, chance: Number.isNaN(p.chance) ? (1 - said) / silent : p.chance }));
  }
  return out;
}
export interface Word {
  text: string;
  /** For every letter: the round it came in, and how long it was then (an F grown out of an F starts part grown). */
  born: Uint8Array;
  first: Float32Array;
}
export const MOST = 400000;
/** One round: every letter that has a rule is replaced. */
export function rewrite(w: Word, r: Rules, round: number, rand: () => number): Word {
  const out: string[] = [];
  const born: number[] = [];
  const first: number[] = [];
  for (let i = 0; i < w.text.length; i++) {
    const c = w.text[i]!;
    const list = r[c];
    if (!list || out.length > MOST) {
      out.push(c);
      born.push(w.born[i]!);
      first.push(w.first[i]!);
      continue;
    }
    let pick = rand();
    let to = list[list.length - 1]!.to;
    for (const o of list) {
      pick -= o.chance;
      if (pick < 0) {
        to = o.to;
        break;
      }
    }
    // An F that becomes several in a row is as long as before when they start.
    let depth = 0;
    let row = 0;
    for (const q of to) {
      if (q === "[") depth++;
      else if (q === "]") depth--;
      else if (q === "F" && depth === 0) row++;
    }
    depth = 0;
    for (const q of to) {
      if (q === "[") depth++;
      else if (q === "]") depth--;
      out.push(q);
      born.push(round);
      first.push(c === "F" && q === "F" && depth === 0 ? 1 / row : 0);
    }
  }
  return { text: out.join(""), born: Uint8Array.from(born), first: Float32Array.from(first) };
}
export function begin(axiom: string): Word {
  return { text: axiom, born: new Uint8Array(axiom.length), first: new Float32Array(axiom.length) };
}
export interface Reading {
  /** Degrees for + − & ^, and for / \. */
  angle: number;
  roll: number;
  /** What a " does to lengths, and a ! to thickness. */
  shorter: number;
  thinner: number;
  /** Thickness against length at the start, and how strongly wood is bent down (negative: up). */
  thick: number;
  droop: number;
  /** Unevenness of angles (0…1). */
  uneven: number;
}
type Three = [number, number, number];
export interface Trace {
  /** Wood: from, to, thickness and depth of branching, 8 numbers a piece. */
  wood: number[];
  /** Leaves and flowers: place, heading, up, size, kind (0 leaf, 1 flower): 11 numbers each. */
  leaves: number[];
}
/** The turtle's walk. `age` is the round it is, with its fraction: the newest letters are only part grown. */
export function walk(w: Word, q: Reading, age: number, rand: () => number = random(1)): Trace {
  const out: Trace = { wood: [], leaves: [] };
  // Heading, left and up.
  let h: Three = [0, 1, 0];
  let l: Three = [-1, 0, 0];
  let u: Three = [0, 0, 1];
  let p: Three = [0, 0, 0];
  let long = 1;
  let wide = q.thick;
  let depth = 0;
  const kept: [Three, Three, Three, Three, number, number][] = [];
  const turn = (a: Three, b: Three, deg: number): [Three, Three] => {
    const t = ((deg * Math.PI) / 180) * (1 + q.uneven * (rand() - 0.5));
    const [c, s] = [Math.cos(t), Math.sin(t)];
    return [
      [a[0] * c + b[0] * s, a[1] * c + b[1] * s, a[2] * c + b[2] * s],
      [b[0] * c - a[0] * s, b[1] * c - a[1] * s, b[2] * c - a[2] * s],
    ];
  };
  for (let i = 0; i < w.text.length; i++) {
    const c = w.text[i]!;
    const grown = age - w.born[i]! + 1;
    const share = grown >= 1 || w.born[i] === 0 ? 1 : w.first[i]! + (1 - w.first[i]!) * Math.max(0, grown);
    switch (c) {
      case "F":
      case "f": {
        const s = long * share;
        const n: Three = [p[0] + h[0] * s, p[1] + h[1] * s, p[2] + h[2] * s];
        if (c === "F" && s > 1e-5) out.wood.push(...p, ...n, wide * (0.3 + 0.7 * share), depth);
        p = n;
        if (q.droop !== 0) {
          // Weight turns the heading towards the ground, most where it is level.
          const level = Math.hypot(h[0], h[2]);
          const a = q.droop * level * s;
          const d = norm([h[0], h[1] - a, h[2]]);
          h = d;
          const k = l[0] * h[0] + l[1] * h[1] + l[2] * h[2];
          l = norm([l[0] - k * h[0], l[1] - k * h[1], l[2] - k * h[2]]);
          u = [h[1] * l[2] - h[2] * l[1], h[2] * l[0] - h[0] * l[2], h[0] * l[1] - h[1] * l[0]];
        }
        break;
      }
      case "+":
        [h, l] = turn(h, l, q.angle);
        break;
      case "-":
        [h, l] = turn(h, l, -q.angle);
        break;
      case "&":
        [h, u] = turn(h, u, -q.angle);
        break;
      case "^":
        [h, u] = turn(h, u, q.angle);
        break;
      case "/":
        [l, u] = turn(l, u, q.roll);
        break;
      case "\\":
        [l, u] = turn(l, u, -q.roll);
        break;
      case "|":
        h = [-h[0], -h[1], -h[2]];
        l = [-l[0], -l[1], -l[2]];
        break;
      case "$": {
        // Rolls until its left is level.
        const m = Math.hypot(h[0], h[2]);
        if (m > 1e-4) {
          l = [h[2] / m, 0, -h[0] / m];
          u = [h[1] * l[2] - h[2] * l[1], h[2] * l[0] - h[0] * l[2], h[0] * l[1] - h[1] * l[0]];
        }
        break;
      }
      case "[":
        kept.push([p, h, l, u, long, wide]);
        depth++;
        break;
      case "]":
        [p, h, l, u, long, wide] = kept.pop() ?? [p, h, l, u, long, wide];
        depth--;
        break;
      case '"':
        long *= q.shorter;
        break;
      case "!":
        wide *= q.thinner;
        break;
      case "L":
      case "K":
        if (share > 0.02) out.leaves.push(...p, ...h, ...u, long * share, c === "K" ? 1 : 0);
        break;
    }
  }
  return out;
}
const norm = (v: Three): Three => {
  const m = Math.hypot(...v) || 1;
  return [v[0] / m, v[1] / m, v[2] / m];
};

export interface Kind extends Reading {
  axiom: string;
  rules: Rules;
  rounds: number;
  /** Size of a leaf against a length, and its colour; bark's too. */
  leaf: number;
  green: [number, number, number];
  bloom?: [number, number, number];
  flat?: boolean;
  text: string[];
}
const kind = (axiom: string, lines: string[], rounds: number, q: Partial<Kind>): Kind => ({ axiom, rules: rules(...lines), rounds, angle: 25, roll: 137.5, shorter: 0.85, thinner: 0.7, thick: 0.08, droop: 0, uneven: 0.15, leaf: 1.2, green: [0.3, 0.55, 0.2], text: lines, ...q });
/** Plants to grow, most of them from Prusinkiewicz and Lindenmayer's book. */
export const KINDS: Record<string, Kind> = {
  "Bush": kind("A", ['A -> [&FL!A]/////[&FL!A]///////[&FL!A]', "F -> S/////F", "S -> FL"], 7, { angle: 22.5, roll: 22.5, thinner: 0.72, thick: 0.5, leaf: 2.4, green: [0.32, 0.6, 0.22] }),
  "Tree": kind("FFFA", ['A -> F![&"BL]/A | 0.1: F/A', 'B -> F![-"$CL]"CL', 'C -> F![+"$BL]"BL'], 11, { angle: 45, roll: 137.5, shorter: 0.88, thinner: 0.74, thick: 0.36, droop: -0.03, uneven: 0.3, leaf: 1.1, green: [0.27, 0.5, 0.17] }),
  "Weed": kind("F", ["F -> 0.34: F[+FL]F[-FL]F | 0.33: F[+FL]F | 0.33: F[-FL]F"], 5, { angle: 26, thick: 0.35, thinner: 1, uneven: 0.4, leaf: 2.6, green: [0.38, 0.6, 0.24], flat: true }),
  "Fern": kind("X", ["X -> F+[[X]-X]-F[-FX]+X", "F -> FF"], 6, { angle: 23, thick: 0.42, thinner: 1, uneven: 0.12, green: [0.3, 0.55, 0.22], flat: true }),
  "Umbel": kind("SA", ["S -> FS[&FL]/", 'A -> F[^"U]//////[^"U]//////[^"U]/A', 'U -> !F[&"!FK]/[&"!FK]/[&"!FK]/[&"!FK]/[&"!FK]/[&"!FK]/[&"!FK]"!FK'], 5, { angle: 32, roll: 137.5, shorter: 0.62, thick: 0.1, thinner: 0.75, uneven: 0.25, leaf: 1.6, green: [0.34, 0.57, 0.24], bloom: [0.96, 0.95, 0.88] }),
  "Hilbert's curve": kind("A", ["A -> B-F+CFC+F-D&F^D-F+&&CFC+F+B//", "B -> A&F^CFB^F^D^^-F-D^|F^B|FC^F^A//", "C -> |D^|F^B-F+C^F^A&&FA&F^C+F+B^F^D//", "D -> |CFB-F+B|FA&F^A&&FB-F+B|FC//"], 3, { angle: 90, roll: 90, uneven: 0, thick: 0.16, thinner: 1, leaf: 0 }),
};
