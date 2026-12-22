// A flat, furnished. First its rooms: the outline is cut up by area
// (squarified treemap: Bruls, Huizing and van Wijk, 2000; for floor plans,
// Marson and Musse, 2010), again and again in other orders, until the plan
// keeps the rules a plan should keep. Then the furniture, room by room, as a
// constraint problem: each piece has some hundreds of places it could stand,
// and no two may get in each other's way. It is solved as one solves a
// sudoku: place the piece with the fewest places left, strike out what that
// rules out for the others, and if one has none left, go back.

import { random } from "../shared/kit.ts";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type Use = "hall" | "living" | "kitchen" | "bedroom" | "bath" | "study";
export interface Room extends Rect {
  use: Use;
  area: number;
}
export interface Door {
  /** Middle, whether its wall runs up and down, and the rooms on each side (−1: outside). */
  x: number;
  y: number;
  upright: boolean;
  a: number;
  b: number;
}
export interface Window {
  x: number;
  y: number;
  long: number;
  upright: boolean;
  room: number;
}
export interface Plan {
  w: number;
  h: number;
  rooms: Room[];
  doors: Door[];
  windows: Window[];
  tries: number;
}
const WANTS: Record<Use, number> = { hall: 7, living: 26, kitchen: 11, bedroom: 14, bath: 5.5, study: 9 };

/** Cuts a rectangle into parts of given areas, each as near a square as can be. */
export function squarify(areas: number[], r: Rect): Rect[] {
  const out: Rect[] = [];
  let { x, y, w, h } = r;
  let i = 0;
  const worst = (row: number[], side: number): number => {
    const s = row.reduce((a, b) => a + b, 0);
    return Math.max(...row.map((v) => Math.max((side * side * v) / (s * s), (s * s) / (side * side * v))));
  };
  while (i < areas.length) {
    const side = Math.min(w, h);
    const row = [areas[i]!];
    while (i + row.length < areas.length && worst([...row, areas[i + row.length]!], side) <= worst(row, side)) row.push(areas[i + row.length]!);
    const s = row.reduce((a, b) => a + b, 0);
    const deep = s / side;
    let at = 0;
    for (const v of row) {
      const long = v / deep;
      out.push(w <= h ? { x: x + at, y, w: long, h: deep } : { x, y: y + at, w: deep, h: long });
      at += long;
    }
    if (w <= h) {
      y += deep;
      h -= deep;
    } else {
      x += deep;
      w -= deep;
    }
    i += row.length;
  }
  return out;
}
/** The stretch of wall two rooms share, if any. */
export function shared(a: Rect, b: Rect): { x: number; y: number; long: number; upright: boolean } | null {
  const e = 1e-6;
  for (const [p, q] of [[a, b], [b, a]] as const) {
    if (Math.abs(p.x + p.w - q.x) < e) {
      const lo = Math.max(p.y, q.y);
      const hi = Math.min(p.y + p.h, q.y + q.h);
      if (hi - lo > e) return { x: q.x, y: (lo + hi) / 2, long: hi - lo, upright: true };
    }
    if (Math.abs(p.y + p.h - q.y) < e) {
      const lo = Math.max(p.x, q.x);
      const hi = Math.min(p.x + p.w, q.x + q.w);
      if (hi - lo > e) return { x: (lo + hi) / 2, y: q.y, long: hi - lo, upright: false };
    }
  }
  return null;
}
export function design(bedrooms: number, study: boolean, seed: number): Plan {
  const rand = random(seed);
  const uses: Use[] = ["living", "kitchen", "hall", "bath", ...Array.from({ length: bedrooms }, (): Use => "bedroom"), ...(study ? (["study"] as Use[]) : [])];
  let tries = 0;
  let fallback: Plan | null = null;
  while (tries < 4000) {
    tries++;
    const list = uses.map((use) => ({ use, area: WANTS[use] * (0.85 + 0.35 * rand()) }));
    // Any order will do for the cutting; that is where the plans differ.
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [list[i], list[j]] = [list[j]!, list[i]!];
    }
    const total = list.reduce((a, r) => a + r.area, 0);
    const shape = 1.15 + 0.5 * rand();
    const [w, h] = [Math.sqrt(total * shape), Math.sqrt(total / shape)];
    const rects = squarify(list.map((r) => r.area), { x: 0, y: 0, w, h });
    const rooms: Room[] = rects.map((r, i) => ({ ...r, use: list[i]!.use, area: list[i]!.area }));
    const plan = fit(rooms, w, h, tries);
    if (!plan) continue;
    fallback = plan;
    break;
  }
  return fallback ?? { w: 1, h: 1, rooms: [], doors: [], windows: [], tries };
}
/** Doors and windows for a plan, or null if it breaks a rule. */
function fit(rooms: Room[], w: number, h: number, tries: number): Plan | null {
  const least = Math.min(...rooms.map((r) => Math.min(r.w, r.h)));
  if (least < 1.5) return null;
  if (rooms.some((r) => Math.max(r.w / r.h, r.h / r.w) > 2.1 && r.use !== "hall")) return null;
  const outer = (r: Room): { x: number; y: number; long: number; upright: boolean }[] => {
    const o = [];
    if (r.y < 1e-6) o.push({ x: r.x + r.w / 2, y: 0, long: r.w, upright: false });
    if (r.y + r.h > h - 1e-6) o.push({ x: r.x + r.w / 2, y: h, long: r.w, upright: false });
    if (r.x < 1e-6) o.push({ x: 0, y: r.y + r.h / 2, long: r.h, upright: true });
    if (r.x + r.w > w - 1e-6) o.push({ x: w, y: r.y + r.h / 2, long: r.h, upright: true });
    return o.filter((q) => q.long > 1.3);
  };
  const hall = rooms.findIndex((r) => r.use === "hall");
  const living = rooms.findIndex((r) => r.use === "living");
  const kitchen = rooms.findIndex((r) => r.use === "kitchen");
  // Rooms to live in need daylight, and the hall a way out.
  if (rooms.some((r) => r.use !== "bath" && outer(r).length === 0)) return null;
  const doors: Door[] = [];
  const link = (a: number, b: number): boolean => {
    const s = shared(rooms[a]!, rooms[b]!);
    if (!s || s.long < 1.15) return false;
    // Near one end of the stretch, which leaves longer walls for furniture.
    const off = s.long / 2 - 0.62;
    doors.push(s.upright ? { x: s.x, y: s.y - off, upright: true, a, b } : { x: s.x - off, y: s.y, upright: false, a, b });
    return true;
  };
  if (!link(hall, living)) return null;
  if (!link(living, kitchen)) return null;
  // Everything else opens on the hall, or at worst on the living room; never through a bedroom.
  for (let i = 0; i < rooms.length; i++) {
    if (i === hall || i === living || i === kitchen) continue;
    if (!link(hall, i) && (rooms[i]!.use === "bath" || !link(living, i))) return null;
  }
  const out = outer(rooms[hall]!)[0]!;
  doors.push({ x: out.x, y: out.y, upright: out.upright, a: hall, b: -1 });
  const windows: Window[] = [];
  rooms.forEach((r, i) => {
    if (r.use === "hall") return;
    for (const o of outer(r).slice(0, r.use === "bath" || r.use === "bedroom" ? 1 : 2)) windows.push({ x: o.x, y: o.y, upright: o.upright, long: Math.min(o.long - 0.5, r.use === "bath" ? 0.7 : 1.8), room: i });
  });
  return { w, h, rooms, doors, windows, tries };
}

/** A piece of furniture: its footprint with its back to a wall, and the room it needs in front. */
export interface Piece {
  name: string;
  wide: number;
  deep: number;
  front: number;
  colour: string;
  /** Too tall to stand before a window; may stand away from the walls. */
  tall?: boolean;
  free?: boolean;
  /** It has to face this one, or stand beside it. */
  faces?: string;
  beside?: string;
}
export const SETS: Record<Use, Piece[]> = {
  bedroom: [
    { name: "bed", wide: 1.6, deep: 2, front: 0.6, colour: "#7d9cc9" },
    { name: "wardrobe", wide: 1.8, deep: 0.6, front: 0.7, colour: "#a07850", tall: true },
    { name: "bedside table", wide: 0.45, deep: 0.4, front: 0, colour: "#8d6b48", beside: "bed" },
    { name: "chest", wide: 1, deep: 0.45, front: 0.6, colour: "#b58a5c" },
  ],
  living: [
    { name: "sofa", wide: 2.1, deep: 0.9, front: 0.8, colour: "#c97b63" },
    { name: "television", wide: 1.4, deep: 0.4, front: 0.8, colour: "#3d4454", faces: "sofa" },
    { name: "table", wide: 1.6, deep: 0.9, front: 0.7, colour: "#b58a5c", free: true },
    { name: "bookshelf", wide: 1.6, deep: 0.35, front: 0.6, colour: "#8d6b48", tall: true },
    { name: "armchair", wide: 0.85, deep: 0.85, front: 0.5, colour: "#d8a15e" },
  ],
  kitchen: [
    { name: "worktop", wide: 1.8, deep: 0.6, front: 0.9, colour: "#d6d9de" },
    { name: "cooker", wide: 0.6, deep: 0.6, front: 0.9, colour: "#5a6272", beside: "worktop" },
    { name: "fridge", wide: 0.6, deep: 0.65, front: 0.8, colour: "#eef1f5", tall: true },
    { name: "table", wide: 1, deep: 0.7, front: 0.4, colour: "#b58a5c" },
  ],
  bath: [
    { name: "shower", wide: 0.9, deep: 0.9, front: 0.5, colour: "#9fc6d8", tall: true },
    { name: "basin", wide: 0.6, deep: 0.45, front: 0.6, colour: "#eef1f5" },
    { name: "toilet", wide: 0.4, deep: 0.65, front: 0.5, colour: "#ffffff" },
  ],
  hall: [
    { name: "coats", wide: 1, deep: 0.35, front: 0.6, colour: "#8d6b48", tall: true },
  ],
  study: [
    { name: "desk", wide: 1.4, deep: 0.7, front: 0.8, colour: "#b58a5c" },
    { name: "bookshelf", wide: 1.2, deep: 0.35, front: 0.6, colour: "#8d6b48", tall: true },
    { name: "armchair", wide: 0.8, deep: 0.8, front: 0.4, colour: "#d8a15e" },
  ],
};
export interface Place extends Rect {
  /** The free room it needs before it, and which way it faces: 0 right, 1 down, 2 left, 3 up. */
  zone: Rect;
  side: number;
}
export const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6;
/** Every place where a piece could stand in a room by itself. */
export function places(p: Piece, r: Room, doors: Rect[], windows: Rect[], pitch = 0.2): Place[] {
  const out: Place[] = [];
  const gap = 0.06;
  const inside = (q: Rect): boolean => q.x >= r.x + gap - 1e-6 && q.y >= r.y + gap - 1e-6 && q.x + q.w <= r.x + r.w - gap + 1e-6 && q.y + q.h <= r.y + r.h - gap + 1e-6;
  for (let side = 0; side < 4; side++) {
    const across = side % 2 === 0;
    const [w, h] = across ? [p.deep, p.wide] : [p.wide, p.deep];
    const xs: number[] = [];
    const ys: number[] = [];
    const run = (from: number, to: number, list: number[]): void => {
      if (to < from - 1e-6) return;
      const n = Math.max(1, Math.round((to - from) / pitch));
      for (let k = 0; k <= n; k++) list.push(from + ((to - from) * k) / n);
    };
    // Back to the wall behind it, or, if it may, anywhere.
    if (p.free) {
      const step = pitch;
      pitch = 0.4;
      run(r.x + 0.7, r.x + r.w - 0.7 - w, xs);
      run(r.y + 0.7, r.y + r.h - 0.7 - h, ys);
      pitch = step;
    } else if (across) {
      xs.push(side === 0 ? r.x + gap : r.x + r.w - gap - w);
      run(r.y + gap, r.y + r.h - gap - h, ys);
    } else {
      ys.push(side === 1 ? r.y + gap : r.y + r.h - gap - h);
      run(r.x + gap, r.x + r.w - gap - w, xs);
    }
    for (const x of xs) {
      for (const y of ys) {
        const at = { x, y, w, h };
        const zone = side === 0 ? { x: x + w, y, w: p.front, h } : side === 1 ? { x, y: y + h, w, h: p.front } : side === 2 ? { x: x - p.front, y, w: p.front, h } : { x, y: y - p.front, w, h: p.front };
        if (!inside(at) || (p.front > 0 && !inside(zone))) continue;
        if (doors.some((d) => overlap(at, d))) continue;
        if (p.tall && windows.some((v) => overlap(at, v))) continue;
        out.push({ ...at, zone, side });
      }
    }
  }
  return out;
}
/** Whether two pieces may stand so. */
export function agree(p: Piece, a: Place, q: Piece, b: Place): boolean {
  if (overlap(a, b)) return false;
  // Nothing stands in the room another needs, but for things that go together.
  const pair = p.beside === q.name || q.beside === p.name;
  if (!pair && ((p.front > 0 && overlap(a.zone, b)) || (q.front > 0 && overlap(b.zone, a)))) return false;
  for (const [m, am, n, bn] of [[p, a, q, b], [q, b, p, a]] as const) {
    if (m.beside === n.name) {
      // Side by side with their backs to the same wall.
      if (am.side !== bn.side) return false;
      const along = am.side % 2 === 0 ? Math.max(bn.y - am.y - am.h, am.y - bn.y - bn.h) : Math.max(bn.x - am.x - am.w, am.x - bn.x - bn.w);
      if (along < -1e-6 || along > 0.16) return false;
    }
    if (m.faces === n.name) {
      if ((am.side + 2) % 4 !== bn.side) return false;
      const off = am.side % 2 === 0 ? Math.abs(am.y + am.h / 2 - bn.y - bn.h / 2) : Math.abs(am.x + am.w / 2 - bn.x - bn.w / 2);
      if (off > 0.45) return false;
    }
  }
  return true;
}
/** The search for one room, a step at a time. */
export class Solver {
  readonly pieces: Piece[];
  readonly options: Place[][];
  /** Which options are still open, and, on the way back, what each choice struck out. */
  open: Uint8Array[];
  left: number[];
  chosen: number[];
  private trail: { piece: number; option: number; struck: [number, number][]; tried: number[] }[] = [];
  steps = 0;
  backs = 0;
  state: "going" | "done" | "stuck" = "going";
  /** Pieces given up because the room cannot hold them. */
  dropped: string[] = [];
  private rand: () => number;
  private order: number[][];
  constructor(room: Room, doors: Rect[], windows: Rect[], rand: () => number) {
    this.rand = rand;
    const all = SETS[room.use];
    const opts = all.map((p) => places(p, room, doors, windows));
    this.pieces = all.filter((_, i) => opts[i]!.length > 0);
    this.dropped = all.filter((_, i) => opts[i]!.length === 0).map((p) => p.name);
    this.options = opts.filter((o) => o.length > 0);
    // What goes beside or faces a piece that is not here has no rule to keep.
    this.pieces = this.pieces.map((p) => ({ ...p, beside: this.pieces.some((q) => q.name === p.beside) ? p.beside : undefined, faces: this.pieces.some((q) => q.name === p.faces) ? p.faces : undefined }) as Piece);
    this.open = this.options.map((o) => new Uint8Array(o.length).fill(1));
    this.left = this.options.map((o) => o.length);
    this.chosen = this.options.map(() => -1);
    this.order = this.options.map((o) => shuffle(o.length, rand));
    if (this.pieces.length === 0) this.state = "done";
  }
  step(): void {
    if (this.state !== "going") return;
    this.steps++;
    // The piece with the fewest places left goes next.
    let next = -1;
    for (let i = 0; i < this.pieces.length; i++) if (this.chosen[i]! < 0 && (next < 0 || this.left[i]! < this.left[next]!)) next = i;
    if (next < 0) {
      this.state = "done";
      return;
    }
    const option = this.order[next]!.find((o) => this.open[next]![o]);
    if (option === undefined) {
      this.back();
      return;
    }
    const struck: [number, number][] = [];
    this.chosen[next] = option;
    const at = this.options[next]![option]!;
    for (let i = 0; i < this.pieces.length; i++) {
      if (this.chosen[i]! >= 0) continue;
      this.options[i]!.forEach((b, o) => {
        if (this.open[i]![o] && !agree(this.pieces[next]!, at, this.pieces[i]!, b)) {
          this.open[i]![o] = 0;
          this.left[i]!--;
          struck.push([i, o]);
        }
      });
    }
    this.trail.push({ piece: next, option, struck, tried: [] });
    if (this.left.some((n, i) => n === 0 && this.chosen[i]! < 0)) this.back();
  }
  private back(): void {
    this.backs++;
    const t = this.trail.pop();
    if (!t || this.backs > 160) {
      // No way at all: do without the last piece and begin again.
      this.dropped.push(this.pieces[this.pieces.length - 1]!.name);
      this.pieces.pop();
      this.options.pop();
      this.open = this.options.map((o) => new Uint8Array(o.length).fill(1));
      this.left = this.options.map((o) => o.length);
      this.chosen = this.options.map(() => -1);
      this.order = this.options.map((o) => shuffle(o.length, this.rand));
      this.trail = [];
      this.backs = 0;
      if (this.pieces.length === 0) this.state = "stuck";
      return;
    }
    for (const [i, o] of t.struck) {
      this.open[i]![o] = 1;
      this.left[i]!++;
    }
    this.chosen[t.piece] = -1;
    // That place is ruled out, for as long as those before it stand.
    this.open[t.piece]![t.option] = 0;
    this.left[t.piece]!--;
    const before = this.trail[this.trail.length - 1];
    if (before) before.struck.push([t.piece, t.option]);
  }
}
function shuffle(n: number, rand: () => number): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
/** What must stay clear for a door, and the stretch before a window, in one room. */
export function clearings(plan: Plan, room: number): { doors: Rect[]; windows: Rect[] } {
  const r = plan.rooms[room]!;
  const doors = plan.doors
    .filter((d) => d.a === room || d.b === room)
    .map((d) => (d.upright ? { x: d.x > r.x + r.w / 2 ? d.x - 0.85 : d.x, y: d.y - 0.45, w: 0.85, h: 0.9 } : { x: d.x - 0.45, y: d.y > r.y + r.h / 2 ? d.y - 0.85 : d.y, w: 0.9, h: 0.85 }));
  const windows = plan.windows.filter((v) => v.room === room).map((v) => (v.upright ? { x: v.x > r.x + r.w / 2 ? v.x - 0.4 : v.x, y: v.y - v.long / 2, w: 0.4, h: v.long } : { x: v.x - v.long / 2, y: v.y > r.y + r.h / 2 ? v.y - 0.4 : v.y, w: v.long, h: 0.4 }));
  return { doors, windows };
}
