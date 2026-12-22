// A split grammar for buildings (Wonka, Wimmer, Sillion and Ribarsky, "Instant
// Architecture", 2003; Müller and others, "Procedural Modeling of Buildings",
// 2006). A shape is a box with a name. A rule takes a box of one name and cuts
// it into boxes of others: a house into front and roof, a front into floors, a
// floor into bays, a bay into wall and window, a window into frame and glass.
// Shapes with no rule are built as they are.

import { random } from "../shared/kit.ts";

export type V = [number, number, number];
/** A box: its corner, its size, and which way its front faces (quarter turns about the upright). */
export interface Shape {
  name: string;
  /** Lower left front corner as seen from before its front, and size: across, up, deep. */
  at: V;
  size: V;
  turn: number;
  /** Depth in the tree of rules, the floor it is on, and its place in the row. */
  level: number;
  floor: number;
  no: number;
  last: boolean;
}
export interface Part extends Shape {
  colour: V;
  gloss: number;
  /** A roof: a prism with its ridge along the front, or hipped. */
  kind: "box" | "gable" | "hip";
}
const DIR: [number, number][] = [[1, 0], [0, -1], [-1, 0], [0, 1]]; // across
const IN: [number, number][] = [[0, -1], [-1, 0], [0, 1], [1, 0]]; // inwards
/** A point of a shape's own space, in the world's. */
export function place(s: Shape, across: number, up: number, deep: number): V {
  const [ax, az] = DIR[s.turn]!;
  const [ix, iz] = IN[s.turn]!;
  return [s.at[0] + ax * across + ix * deep, s.at[1] + up, s.at[2] + az * across + iz * deep];
}
const sub = (s: Shape, name: string, across: number, up: number, deep: number, w: number, h: number, d: number, more: Partial<Shape> = {}): Shape => ({ ...s, name, at: place(s, across, up, deep), size: [w, h, d], level: s.level + 1, ...more });
/** Cuts a length into fixed pieces and pieces that share what is left. A minus stands for "so much of the rest". */
export function split(total: number, parts: number[]): [number, number][] {
  const fixed = parts.reduce((a, p) => a + (p > 0 ? p : 0), 0);
  const loose = parts.reduce((a, p) => a + (p < 0 ? -p : 0), 0);
  const unit = loose ? Math.max(0, total - fixed) / loose : 0;
  const k = fixed > total ? total / fixed : 1;
  let at = 0;
  return parts.map((p) => {
    const l = p > 0 ? p * k : -p * unit;
    at += l;
    return [at - l, l];
  });
}
/** As many equal pieces of about this length as go in. */
export function repeat(total: number, about: number): [number, number][] {
  const n = Math.max(1, Math.round(total / about));
  return Array.from({ length: n }, (_, i) => [(i * total) / n, total / n]);
}

export interface Style {
  floor: number;
  ground: number;
  bay: number;
  wall: V;
  trim: V;
  glass: V;
  roof: V;
  roofing: "flat" | "gable" | "hip" | "mansard" | "steps";
  shop: boolean;
  balconies: number;
  /** Timber framing, glass from edge to edge, bands under the windows, arches of brick. */
  frame: boolean;
  curtain: boolean;
  bands: boolean;
  shutters: boolean;
}
export const STYLES: Record<string, Style> = {
  "Boulevard": { floor: 3.2, ground: 4.2, bay: 2.3, wall: [0.86, 0.8, 0.68], trim: [0.93, 0.89, 0.8], glass: [0.3, 0.38, 0.46], roof: [0.38, 0.42, 0.48], roofing: "mansard", shop: true, balconies: 0.7, frame: false, curtain: false, bands: true, shutters: false },
  "Brick tenement": { floor: 3.1, ground: 3.6, bay: 2, wall: [0.62, 0.32, 0.24], trim: [0.82, 0.76, 0.66], glass: [0.24, 0.3, 0.36], roof: [0.3, 0.28, 0.28], roofing: "flat", shop: true, balconies: 0, frame: false, curtain: false, bands: true, shutters: false },
  "Timbered house": { floor: 2.6, ground: 2.8, bay: 1.7, wall: [0.92, 0.88, 0.78], trim: [0.33, 0.22, 0.15], glass: [0.32, 0.36, 0.36], roof: [0.6, 0.29, 0.2], roofing: "gable", shop: false, balconies: 0, frame: true, curtain: false, bands: false, shutters: true },
  "Glass tower": { floor: 3.6, ground: 5.4, bay: 1.7, wall: [0.62, 0.66, 0.71], trim: [0.75, 0.79, 0.84], glass: [0.32, 0.5, 0.64], roof: [0.5, 0.53, 0.57], roofing: "steps", shop: true, balconies: 0, frame: false, curtain: true, bands: false, shutters: false },
  "Villa": { floor: 3, ground: 3.2, bay: 2.6, wall: [0.9, 0.72, 0.55], trim: [0.96, 0.94, 0.89], glass: [0.3, 0.4, 0.5], roof: [0.68, 0.36, 0.25], roofing: "hip", shop: false, balconies: 0.35, frame: false, curtain: false, bands: true, shutters: true },
};
export interface Brief {
  style: Style;
  floors: number;
  seed: number;
}
type Rule = (s: Shape, b: Brief, chance: (s: Shape) => number) => Shape[];
/** The rules. Each is a name, and what a shape of that name becomes. */
export const RULES: Record<string, Rule> = {
  // A plot: one block, or a block and a wing, or a tower that steps back.
  Plot: (s, b, chance) => {
    const [w, , d] = s.size;
    const h = b.style.ground + (b.floors - 1) * b.style.floor;
    if (b.style.roofing === "steps" && b.floors > 7) {
      // Set back as it rises.
      return [0, 1, 2].flatMap((k) => {
        const [lo, hi] = [[0, 0.45, 0.8][k]!, [0.45, 0.8, 1][k]!].map((v) => b.style.ground + Math.round(v * (b.floors - 1)) * b.style.floor) as [number, number];
        const c = k * 0.12;
        return [sub(s, "Block", w * c, k ? lo : 0, d * c, w * (1 - 2 * c), hi - (k ? lo : 0), d * (1 - 2 * c), { floor: k ? Math.round([0, 0.45, 0.8][k]! * (b.floors - 1)) + 1 : 0, last: k === 2 })];
      });
    }
    if (w > 13 && d > 11 && chance(s) < 0.65) {
      // An L: the main house along the street, a wing behind.
      const wing = w * 0.42;
      return [sub(s, "Block", 0, 0, 0, w, h, d * 0.55, { floor: 0, last: true }), sub(s, "Block", 0, 0, d * 0.55, wing, Math.max(b.style.ground, h - b.style.floor), d * 0.45, { floor: 0, last: true })];
    }
    return [sub(s, "Block", 0, 0, 0, w, h, d, { floor: 0, last: true })];
  },
  // A block: four fronts round a core, and a roof.
  Block: (s) => {
    const [w, h, d] = s.size;
    const side = (turn: number, across: number, deep: number, wide: number): Shape => ({ ...s, name: "Front", at: place(s, across, 0, deep), size: [wide, h, 0.4], turn: (s.turn + turn) % 4, level: s.level + 1 });
    return [sub(s, "Core", 0.35, 0, 0.35, w - 0.7, h - 0.02, d - 0.7), side(0, 0, 0, w), side(1, w, 0, d), side(2, w, d, w), side(3, 0, d, d), sub(s, s.last ? "Roof" : "Terrace", 0, h, 0, w, 3, d)];
  },
  Front: (s, b) => {
    const first = s.floor === 0;
    const floors = Math.max(1, Math.round((s.size[1] - (first ? b.style.ground : 0)) / b.style.floor) + (first ? 1 : 0));
    let y = 0;
    const out: Shape[] = [];
    for (let k = 0; k < floors; k++) {
      const h = first && k === 0 ? b.style.ground : b.style.floor;
      out.push(sub(s, first && k === 0 ? "Ground" : "Floor", 0, y, 0, s.size[0], h, s.size[2], { floor: s.floor + k, last: k === floors - 1 }));
      y += h;
    }
    if (!b.style.curtain) out.push(sub(s, "Cornice", -0.25, y - 0.25, -0.3, s.size[0] + 0.5, 0.32, 0.5));
    return out;
  },
  Ground: (s, b) => {
    const bays = repeat(s.size[0], b.style.shop ? b.style.bay * 1.7 : b.style.bay);
    const street = s.turn === 0;
    const door = Math.floor(bays.length / 2);
    return [
      ...bays.map(([x, w], i) => sub(s, street && i === door ? "Entrance" : street && b.style.shop ? "Shop" : "Bay", x, 0, 0, w, s.size[1], s.size[2], { no: i, last: i === bays.length - 1 })),
      ...(b.style.curtain ? [] : [sub(s, "Band", 0, s.size[1] - 0.18, -0.12, s.size[0], 0.22, 0.2)]),
    ];
  },
  Floor: (s, b) => {
    const bays = repeat(s.size[0], b.style.bay);
    const out = bays.map(([x, w], i) => sub(s, b.style.curtain ? "Pane" : "Bay", x, 0, 0, w, s.size[1], s.size[2], { no: i, last: i === bays.length - 1 }));
    if (b.style.bands && s.floor % 2 === 1) out.push(sub(s, "Band", 0, -0.08, -0.08, s.size[0], 0.16, 0.14));
    if (b.style.frame) out.push(sub(s, "Beam", 0, -0.1, -0.06, s.size[0], 0.2, 0.16));
    // On the second and the last floor of a boulevard a balcony runs along the whole front.
    if (b.style.balconies > 0.5 && s.turn === 0 && (s.floor === 1 || s.floor === b.floors - 1) && b.floors > 3) out.push(sub(s, "Balcony", 0.2, 0, -0.75, s.size[0] - 0.4, 0.95, 0.75));
    return out;
  },
  // A bay: wall round a window.
  Bay: (s, b, chance) => {
    const [w, h] = s.size;
    const narrow = b.style.frame ? 0.95 : 1.15;
    const cols = split(w, [-1, Math.min(narrow, w * 0.62), -1]);
    const rows = split(h, [b.style.balconies > 0.5 ? 0.35 : 0.9, -1, 0.42]);
    const [cx, cw] = cols[1]!;
    const [ry, rh] = rows[1]!;
    const out = [
      sub(s, "Wall", 0, 0, 0, cx, h, s.size[2]),
      sub(s, "Wall", cx + cw, 0, 0, w - cx - cw, h, s.size[2]),
      sub(s, "Wall", cx, 0, 0, cw, ry, s.size[2]),
      sub(s, "Wall", cx, ry + rh, 0, cw, h - ry - rh, s.size[2]),
      sub(s, "Window", cx, ry, 0, cw, rh, s.size[2]),
    ];
    if (b.style.frame) {
      out.push(sub(s, "Beam", -0.08, 0, -0.06, 0.17, h, 0.14));
      // A brace here and there, leaning one way or the other.
      if (chance(s) < 0.5) out.push(sub(s, "Beam", w * 0.08, 0.1, -0.05, w * 0.84, 0.14, 0.12));
    }
    if (b.style.balconies > 0 && b.style.balconies < 0.5 && s.turn === 0 && s.floor > 0 && chance(s) < b.style.balconies) out.push(sub(s, "Balcony", cx - 0.35, 0, -0.8, cw + 0.7, 0.95, 0.8));
    return out;
  },
  Window: (s, b, chance) => {
    const [w, h] = s.size;
    const f = 0.09;
    const out = [
      sub(s, "Glass", f, f, 0.2, w - 2 * f, h - 2 * f, 0.05, { no: Math.floor(chance(s) * 100) }),
      sub(s, "Frame", 0, 0, 0.12, f, h, 0.12),
      sub(s, "Frame", w - f, 0, 0.12, f, h, 0.12),
      sub(s, "Frame", 0, 0, 0.12, w, f, 0.12),
      sub(s, "Frame", 0, h - f, 0.12, w, f, 0.12),
      sub(s, "Frame", w / 2 - 0.03, 0, 0.14, 0.06, h, 0.09),
      sub(s, "Frame", 0, h * 0.66, 0.14, w, 0.06, 0.09),
      sub(s, "Sill", -0.1, -0.1, -0.12, w + 0.2, 0.1, 0.3),
    ];
    if (b.style.shutters && s.turn % 2 === 0) out.push(sub(s, "Shutter", -w * 0.42, 0, -0.05, w * 0.4, h, 0.06), sub(s, "Shutter", w * 1.02, 0, -0.05, w * 0.4, h, 0.06));
    return out;
  },
  Shop: (s) => {
    const [w, h, d] = s.size;
    return [
      sub(s, "Pier", 0, 0, -0.04, 0.3, h, d),
      sub(s, "Pier", w - 0.3, 0, -0.04, 0.3, h, d),
      sub(s, "Wall", 0.3, 0, 0, w - 0.6, 0.45, d),
      sub(s, "Glass", 0.3, 0.45, 0.15, w - 0.6, h - 1.35, 0.05, { no: 60 }),
      sub(s, "Awning", 0.25, h - 0.95, -0.9, w - 0.5, 0.12, 1),
      sub(s, "Wall", 0.3, h - 0.9, 0, w - 0.6, 0.9, d),
    ];
  },
  Entrance: (s, b) => {
    const [w, h, d] = s.size;
    const dw = Math.min(1.5, w * 0.6);
    const x = (w - dw) / 2;
    const dh = Math.min(2.5, h - 0.5);
    return [
      sub(s, b.style.curtain ? "Pier" : "Wall", 0, 0, 0, x, h, d),
      sub(s, b.style.curtain ? "Pier" : "Wall", x + dw, 0, 0, w - x - dw, h, d),
      sub(s, "Wall", x, dh, 0, dw, h - dh, d),
      sub(s, "Door", x, 0, 0.22, dw, dh, 0.08),
      sub(s, "Band", x - 0.15, dh, -0.3, dw + 0.3, 0.16, 0.45),
      sub(s, "Step", x - 0.2, 0, -0.5, dw + 0.4, 0.14, 0.6),
    ];
  },
  Pane: (s, _b, chance) => {
    const [w, h] = s.size;
    return [sub(s, "Glass", 0.04, 0.5, 0.08, w - 0.08, h - 0.55, 0.05, { no: Math.floor(chance(s) * 100) }), sub(s, "Wall", 0, 0, 0.05, w, 0.5, 0.2), sub(s, "Frame", -0.05, 0, -0.05, 0.1, h, 0.2)];
  },
  Balcony: (s) => {
    const [w, h, d] = s.size;
    const bars = repeat(w, 0.32);
    return [sub(s, "Slab", 0, -0.12, 0, w, 0.14, d), sub(s, "Rail", 0, h - 0.06, 0, w, 0.06, 0.06), ...bars.map(([x, l]) => sub(s, "Rail", x + l / 2 - 0.015, 0, 0.01, 0.03, h, 0.03))];
  },
  Roof: (s, b, chance) => {
    const [w, , d] = s.size;
    const out: Shape[] = [];
    if (b.style.roofing === "gable" || b.style.roofing === "hip") out.push(sub(s, "Tiles", -0.45, 0, -0.45, w + 0.9, Math.min(w, d) * (b.style.roofing === "gable" ? 0.62 : 0.32), d + 0.9));
    else if (b.style.roofing === "mansard") {
      out.push(sub(s, "Mansard", 0, 0, 0, w, 2.5, d));
      repeat(w, b.style.bay).forEach(([x, l]) => out.push(sub(s, "Dormer", x + l / 2 - 0.6, 0.35, 0.02, 1.2, 1.7, 1.2)));
    } else {
      out.push(sub(s, "Slates", 0.2, 0, 0.2, w - 0.4, 0.1, d - 0.4), sub(s, "Parapet", 0, 0, 0, w, 0.6, 0.25), sub(s, "Parapet", 0, 0, d - 0.25, w, 0.6, 0.25), sub(s, "Parapet", 0, 0, 0, 0.25, 0.6, d), sub(s, "Parapet", w - 0.25, 0, 0, 0.25, 0.6, d));
      out.push(sub(s, "Plant", w * 0.3, 0.1, d * 0.4, w * 0.25, 1.6, d * 0.3));
    }
    if (!b.style.curtain) for (const k of [0.2, 0.75]) if (chance({ ...s, no: k * 100 }) < 0.8) out.push(sub(s, "Chimney", w * k, 0, d * 0.45, 0.7, b.style.roofing === "flat" ? 1.6 : Math.min(w, d) * 0.45 + 1, 0.6));
    return out;
  },
  Terrace: (s) => {
    const [w, , d] = s.size;
    return [sub(s, "Slates", 0, 0, 0, w, 0.08, d), sub(s, "Rail", 0, 0, 0, w, 0.9, 0.05), sub(s, "Rail", 0, 0, 0, 0.05, 0.9, d), sub(s, "Rail", w - 0.05, 0, 0, 0.05, 0.9, d), sub(s, "Rail", 0, 0, d - 0.05, w, 0.9, 0.05)];
  },
  Mansard: (s) => {
    const [w, h, d] = s.size;
    return [0, 1, 2, 3].map((k) => sub(s, "Slates", 0.12 + k * 0.28, (k * h) / 4, 0.12 + k * 0.28, w - 0.24 - k * 0.56, h / 4 + 0.01, d - 0.24 - k * 0.56));
  },
  Dormer: (s) => {
    const [w, h, d] = s.size;
    return [sub(s, "Trim", 0, 0, 0, 0.16, h, d), sub(s, "Trim", w - 0.16, 0, 0, 0.16, h, d), sub(s, "Trim", -0.1, h, -0.1, w + 0.2, 0.18, d + 0.1), sub(s, "Glass", 0.16, 0.1, 0.12, w - 0.32, h - 0.1, 0.05, { no: 20 })];
  },
};
/** Works the rules from one plot, as deep as asked. Shapes cut off before their time are drawn as plain boxes. */
export function derive(plot: Shape, b: Brief, depth: number): { parts: Part[]; rules: number; byLevel: number[] } {
  const parts: Part[] = [];
  const byLevel: number[] = [];
  let rules = 0;
  // Chance that belongs to a place, so that nothing changes when another part of the house does.
  const chance = (s: Shape): number => random(Math.floor((s.at[0] * 131 + s.at[1] * 717 + s.at[2] * 313 + s.no * 17 + s.floor * 97 + b.seed * 1009) * 8) >>> 0)();
  const queue = [plot];
  while (queue.length) {
    const s = queue.pop()!;
    byLevel[s.level] = (byLevel[s.level] ?? 0) + 1;
    const rule = RULES[s.name];
    if (rule && s.level < depth) {
      rules++;
      for (const c of rule(s, b, chance)) if (c.size[0] > 0.005 && c.size[1] > 0.005 && c.size[2] > 0.005) queue.push(c);
      continue;
    }
    parts.push(finish(s, b));
  }
  return { parts, rules, byLevel };
}
function finish(s: Shape, b: Brief): Part {
  const y = b.style;
  const lit = s.no;
  const paint: Record<string, [V, number]> = {
    Wall: [y.wall, 0.03], Core: [y.wall.map((v) => v * 0.6) as V, 0], Pier: [y.trim, 0.05], Trim: [y.trim, 0.05], Cornice: [y.trim, 0.05], Band: [y.trim, 0.05], Sill: [y.trim, 0.05], Parapet: [y.trim, 0.03], Slab: [y.trim, 0.03], Step: [[0.6, 0.6, 0.6], 0],
    Beam: [y.trim, 0.02], Frame: [y.frame ? [0.3, 0.2, 0.14] : [0.92, 0.92, 0.9], 0.1], Shutter: [y.frame ? [0.25, 0.4, 0.3] : [0.3, 0.45, 0.42], 0.05],
    // A window or two has its lamp on.
    Glass: [lit > 91 ? [0.95, 0.8, 0.5] : y.glass.map((v) => v * (0.8 + 0.004 * lit)) as V, 1],
    Door: [[0.35, 0.2, 0.14], 0.3], Awning: [s.no % 2 ? [0.72, 0.25, 0.2] : [0.2, 0.42, 0.36], 0.05], Rail: [[0.2, 0.21, 0.24], 0.4], Slates: [y.roof, 0.12], Tiles: [y.roof, 0.05], Chimney: [[0.55, 0.36, 0.28], 0], Plant: [[0.6, 0.62, 0.64], 0.1],
    // Names that still have rules, when the rules are stopped short.
    Plot: [[0.45, 0.62, 0.42], 0], Block: [[0.55, 0.66, 0.85], 0], Front: [[0.6, 0.72, 0.9], 0], Ground: [[0.92, 0.7, 0.5], 0], Floor: [s.floor % 2 ? [0.72, 0.8, 0.95] : [0.6, 0.7, 0.9], 0], Bay: [(s.no + s.floor) % 2 ? [0.95, 0.86, 0.6] : [0.88, 0.74, 0.5], 0], Shop: [s.no % 2 ? [0.9, 0.6, 0.5] : [0.8, 0.5, 0.42], 0], Entrance: [[0.75, 0.35, 0.35], 0], Window: [[0.45, 0.6, 0.8], 0], Pane: [(s.no + s.floor) % 2 ? [0.6, 0.8, 0.9] : [0.5, 0.7, 0.82], 0], Balcony: [[0.7, 0.6, 0.85], 0], Roof: [[0.85, 0.55, 0.5], 0], Terrace: [[0.75, 0.75, 0.6], 0], Mansard: [y.roof, 0], Dormer: [[0.8, 0.8, 0.75], 0],
  };
  const [colour, gloss] = paint[s.name] ?? [[1, 0, 1], 0];
  const cut = s.name === "Roof" || s.name === "Terrace" ? { size: [s.size[0], 0.5, s.size[2]] as V } : {};
  return { ...s, ...cut, colour: colour as V, gloss, kind: s.name === "Tiles" ? (y.roofing === "gable" ? "gable" : "hip") : "box" };
}
