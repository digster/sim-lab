// The five ways of working the metal: what stands where, and how it moves.

import { clamp, lerp, smoothstep } from "../shared/kit.ts";
import type { Metal } from "../shared/metal.ts";
import { block, DT, floor, Metalwork, NX, profile, roll, type Tool } from "./flow.ts";

/** Speed of a hammer (cells a step's time): a hundredth of sound's, or the metal rings. */
export const PACE = 0.009;
const BASE = 6;
const still = (near: Tool["near"], rub: number): Tool => ({ near, vx: 0, vy: 0, rub, push: [0, 0] });

/** A closed outline to draw, or a circle. */
export type Shape = { points: [number, number][] } | { circle: [number, number, number, number] };
export interface Scene {
  work: Metalwork;
  /** The tool whose push is charted. */
  main: Tool;
  /** Called every step. */
  move(): void;
  shapes(): Shape[];
  /** Whether it is time to begin again. */
  over(): boolean;
  says(): string;
  /** Where a hand on the pane would have the hammer, or null. */
  steer?(x: number, down: boolean): void;
}
export interface Setting {
  metal: Metal;
  heat: number;
  rub: number;
  gap: number;
}
const rect = (x0: number, y0: number, x1: number, y1: number): Shape => ({ points: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] });
/** The metal's box: left, bottom, right, top. */
export function extent(w: Metalwork): [number, number, number, number] {
  let [a, b, c, d] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let p = 0; p < w.count; p++) {
    a = Math.min(a, w.x[p]!);
    b = Math.min(b, w.y[p]!);
    c = Math.max(c, w.x[p]!);
    d = Math.max(d, w.y[p]!);
  }
  return [a, b, c, d];
}

function hammer(s: Setting): Scene {
  const work = new Metalwork(s.metal);
  work.block(34, BASE, 78, BASE + 20, s.heat);
  const half = 11;
  const rest = 34;
  let x = 42;
  let y = BASE + 24;
  let hand: { x: number; down: boolean } | null = null;
  let goal = BASE + 20 * (1 - s.gap * 0.55);
  let blow = 0;
  let coming = true;
  const tool = still(block(() => [x - half, y, x + half, y + 30], 1.5), s.rub);
  work.tools = [still(floor(BASE), s.rub), tool];
  return {
    work,
    main: tool,
    move() {
      let v: number;
      if (hand) {
        v = hand.down ? (y > BASE + 3 ? -PACE : 0) : y < rest ? PACE * 3 : 0;
        if (y > rest - 1) x += clamp(hand.x - x, -0.05, 0.05);
      } else {
        // The smith's plan: along the bar and back, a little deeper each pass.
        const place = [42, 56, 70, 63, 49][blow % 5]!;
        if (Math.abs(place - x) > 0.1) {
          x += clamp(place - x, -0.06, 0.06);
          v = y < goal + 9 ? PACE * 4 : 0;
        } else if (coming) {
          v = -PACE;
          if (y < goal) coming = false;
        } else {
          v = PACE * 4;
          if (y > Math.min(rest, goal + 9)) {
            coming = true;
            blow++;
            if (blow % 5 === 0) goal = Math.max(BASE + 5, goal - 3);
          }
        }
      }
      tool.vy = v;
      y += v * DT;
    },
    shapes: () => [rect(-10, -30, NX + 10, BASE), rect(x - half, y, x + half, y + 60)],
    over: () => !hand && blow >= 10,
    says: () => (hand ? "hold to press, let go to lift" : `blow ${blow + 1}`),
    steer(to, down) {
      hand = { x: clamp(to, 18, NX - 18), down };
    },
  };
}

function rolls(s: Setting): Scene {
  const work = new Metalwork(s.metal);
  const mid = 28;
  const tall = 15;
  const at = 58;
  const r = 15;
  const open = (tall * (1 - s.gap * 0.6)) / 2;
  work.block(10, mid - tall / 2, 47, mid + tall / 2, s.heat);
  const spin = 0.012 / r;
  const top: Tool = { ...still(roll(() => [at, mid + open + r], r), s.rub * 2), spin, cx: at, cy: mid + open + r };
  const under: Tool = { ...still(roll(() => [at, mid - open - r], r), s.rub * 2), spin: -spin, cx: at, cy: mid - open - r };
  let x = 6;
  const pusher = still(block(() => [x - 6, mid - 6, x + 4, mid + 6], 1), 0.2);
  pusher.vx = 0.006;
  work.tools = [top, under, pusher, still(block(() => [-20, 0, 40, mid - tall / 2], 0.5), 0), still(block(() => [78, 0, NX + 20, mid - open - 0.6], 0.5), 0)];
  let turned = 0;
  let steps = 0;
  return {
    work,
    main: top,
    move() {
      x += pusher.vx * DT;
      if (x > 30) pusher.vx = 0;
      turned += spin * DT;
      steps++;
    },
    shapes: () => [
      { circle: [at, mid + open + r, r, -turned] },
      { circle: [at, mid - open - r, r, turned] },
      rect(x - 30, mid - 6, x + 4, mid + 6),
      rect(-20, mid - tall / 2 - 3, 40, mid - tall / 2),
      rect(78, mid - open - 3.6, NX + 20, mid - open - 0.6),
    ],
    over: () => steps > 26000 || extent(work)[2] > NX - 5,
    says: () => {
      const e = extent(work);
      return e[2] > at + 4 ? `${tall} mm down to ${((open * 2 * 15) / tall).toFixed(1)}` : e[2] > at - 10 ? "the rolls have to grip it" : "on its way";
    },
  };
}

function dies(s: Setting): Scene {
  const work = new Metalwork(s.metal);
  const mid = 56;
  const low = 16;
  work.block(mid - 12.5, low - 2.5, mid + 12.5, low + 15, s.heat);
  // Two hollows with a rib between them, sloping sides, and a flat "land" round the edge where the spare metal squeezes out.
  const hollow = (x: number): number => {
    const d = Math.abs(x - mid);
    return 6 * smoothstep(20, 16, d) - 3.4 * smoothstep(8, 4, d);
  };
  let y = 32.5;
  const tool = still(profile((x) => y + hollow(x), true), s.rub);
  work.tools = [still(profile((x) => low - hollow(x), false), s.rub), tool];
  let rest = 0;
  const shut = low + 1.6 + (1 - s.gap) * 3;
  return {
    work,
    main: tool,
    move() {
      tool.vy = y > shut ? -PACE : 0;
      y += tool.vy * DT;
      if (y <= shut) rest++;
    },
    shapes: () => {
      const edge = Array.from({ length: 49 }, (_, i) => mid - 40 + (i * 80) / 48);
      return [
        { points: [...edge.map((x) => [x, low - hollow(x)] as [number, number]), [mid + 40, -20], [mid - 40, -20]] },
        { points: [...edge.map((x) => [x, y + hollow(x)] as [number, number]), [mid + 40, 90], [mid - 40, 90]] },
      ];
    },
    over: () => rest > 4500,
    says: () => (rest > 0 ? "closed: the spare metal is the flash" : "filling the dies"),
  };
}

function extrusion(s: Setting): Scene {
  const work = new Metalwork(s.metal);
  const mid = 28;
  const half = 12;
  const out = half * (1 - s.gap * 0.85);
  const cone = 50;
  work.block(10, mid - half, cone, mid + half, s.heat);
  const wall = (x: number): number => (x < cone + 8 ? lerp(half, out, smoothstep(cone, cone + 8, x)) : lerp(out, out + 3, smoothstep(cone + 14, cone + 17, x)));
  let x = 5;
  const ram = still(block(() => [x - 10, mid - half + 0.2, x + 4, mid + half - 0.2], 0.5), 0.1);
  ram.vx = PACE * 0.7;
  work.tools = [still(profile((q) => mid + wall(q), true), s.rub * 0.4), still(profile((q) => mid - wall(q), false), s.rub * 0.4), ram];
  work.gravity = 0;
  return {
    work,
    main: ram,
    move() {
      x += ram.vx * DT;
    },
    shapes: () => {
      const edge = Array.from({ length: 60 }, (_, i) => -20 + (i * (cone + 38)) / 59);
      return [
        { points: [...edge.map((q) => [q, mid + wall(q)] as [number, number]), [cone + 18, 90], [-20, 90]] },
        { points: [...edge.map((q) => [q, mid - wall(q)] as [number, number]), [cone + 18, -30], [-20, -30]] },
        rect(x - 60, mid - half + 0.2, x + 4, mid + half - 0.2),
      ];
    },
    over: () => extent(work)[2] > NX - 5 || x > cone - 8,
    says: () => `squeezed to ${((out / half) * 100).toFixed(0)}% of its height`,
  };
}

function torch(s: Setting): Scene {
  const work = new Metalwork(s.metal);
  work.block(8, 30, 74, 38, 20);
  work.gravity = 4e-5;
  work.tools = [
    still(block(() => [-10, 38, 22, 80], 0.5), 5),
    still(block(() => [-10, -10, 22, 30], 0.5), 5),
    still(floor(BASE), 0.6),
  ];
  let steps = 0;
  return {
    work,
    main: work.tools[1]!,
    move() {
      steps++;
    },
    shapes: () => [rect(-10, 38, 22, 80), rect(-10, -10, 22, 30), rect(22, -10, NX + 10, BASE)],
    over: () => steps > 40000,
    says: () => "drag to move the torch",
  };
}

export const SCENES: Record<string, (s: Setting) => Scene> = {
  "Hammer and anvil": hammer,
  "Rolling mill": rolls,
  "Closed dies": dies,
  "Extrusion": extrusion,
  "Torch": torch,
};
