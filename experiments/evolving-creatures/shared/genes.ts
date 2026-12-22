// Making creatures at random, and changing them a little.

import { gaussian } from "./kit.ts";
import type { Genome, Link } from "./body.ts";

type Rand = () => number;
export const MOST_JOINTS = 9;
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

const link = (a: number, b: number, rand: Rand, muscle: number): Link => ({ a, b, swing: rand() < muscle ? 0.05 + 0.3 * rand() : 0, phase: rand() });

/** A random creature of 3 to 6 joints: a first link, then each new joint tied to both ends of a link already there. */
export function hatch(rand: Rand): Genome {
  const joints = [{ x: 0.4 * rand() - 0.2, y: 0.3 + 0.8 * rand() }, { x: 0.4 * rand() - 0.2, y: 0.3 + 0.8 * rand() }];
  const links: Link[] = [link(0, 1, rand, 0.3)];
  const count = 3 + Math.floor(rand() * 4);
  while (joints.length < count) {
    const l = links[Math.floor(rand() * links.length)]!;
    joints.push({ x: 1.6 * rand() - 0.8, y: 1.4 * rand() });
    links.push(link(l.a, joints.length - 1, rand, 0.55), link(l.b, joints.length - 1, rand, 0.55));
  }
  return tidy({ joints, links, beat: 0.6 + 1.2 * rand() });
}

export const copy = (g: Genome): Genome => ({ joints: g.joints.map((j) => ({ ...j })), links: g.links.map((l) => ({ ...l })), beat: g.beat });

/** Keeps a body within reason: every link 0.2 to 1.4 m long, the whole in a box about 2 m across. */
export function tidy(g: Genome): Genome {
  for (const j of g.joints) {
    j.x = clamp(j.x, -1, 1);
    j.y = clamp(j.y, 0, 1.8);
  }
  for (let round = 0; round < 6; round++) {
    for (const l of g.links) {
      const a = g.joints[l.a]!;
      const b = g.joints[l.b]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const want = clamp(d, 0.2, 1.4);
      if (want === d) continue;
      const k = d < 1e-6 ? 0 : (want - d) / d / 2;
      const ox = d < 1e-6 ? 0.1 : dx * k;
      const oy = d < 1e-6 ? 0 : dy * k;
      a.x -= ox;
      a.y -= oy;
      b.x += ox;
      b.y += oy;
    }
  }
  g.beat = clamp(g.beat, 0.3, 2.2);
  return g;
}

/** A child: most changes are small, a few alter the body plan. */
export function mutate(parent: Genome, rand: Rand, strength: number, shape: boolean): Genome {
  const g = copy(parent);
  const s = strength;
  for (const l of g.links) {
    if (l.swing > 0) {
      if (rand() < 0.4) l.swing = clamp(l.swing + 0.08 * s * gaussian(rand), 0.02, 0.4);
      if (rand() < 0.4) l.phase = (l.phase + 0.12 * s * gaussian(rand) + 1) % 1;
    }
  }
  if (rand() < 0.3) g.beat += 0.2 * s * gaussian(rand);
  if (shape) {
    for (const j of g.joints) {
      if (rand() < 0.3) {
        j.x += 0.12 * s * gaussian(rand);
        j.y += 0.12 * s * gaussian(rand);
      }
    }
    if (rand() < 0.1 * s) {
      // A bone becomes a muscle, or the other way round.
      const l = g.links[Math.floor(rand() * g.links.length)]!;
      l.swing = l.swing > 0 ? 0 : 0.05 + 0.3 * rand();
    }
    if (rand() < 0.06 * s && g.joints.length < MOST_JOINTS) {
      const l = g.links[Math.floor(rand() * g.links.length)]!;
      const a = g.joints[l.a]!;
      const b = g.joints[l.b]!;
      g.joints.push({ x: (a.x + b.x) / 2 + 0.5 * gaussian(rand), y: (a.y + b.y) / 2 + 0.5 * gaussian(rand) });
      g.links.push(link(l.a, g.joints.length - 1, rand, 0.55), link(l.b, g.joints.length - 1, rand, 0.55));
    }
    if (rand() < 0.05 * s && g.joints.length > 3) {
      // Lose a joint that nothing else hangs on.
      const loose = g.joints.map((_, i) => i).filter((i) => g.links.filter((l) => l.a === i || l.b === i).length === 2);
      const i = loose[Math.floor(rand() * loose.length)];
      if (i !== undefined) {
        g.joints.splice(i, 1);
        g.links = g.links.filter((l) => l.a !== i && l.b !== i).map((l) => ({ ...l, a: l.a > i ? l.a - 1 : l.a, b: l.b > i ? l.b - 1 : l.b }));
      }
    }
  }
  if (!g.links.some((l) => l.swing > 0)) g.links[Math.floor(rand() * g.links.length)]!.swing = 0.2;
  return tidy(g);
}

/** Bodies drawn by hand, for evolving only how they move. */
export const PLANS: Record<string, Genome> = (() => {
  const plan = (joints: [number, number][], bones: [number, number][], muscles: [number, number][], beat = 1.2): Genome => ({
    joints: joints.map(([x, y]) => ({ x, y })),
    links: [...bones.map(([a, b]) => ({ a, b, swing: 0, phase: 0 })), ...muscles.map(([a, b]) => ({ a, b, swing: 0.1, phase: 0 }))],
    beat,
  });
  return {
    // A hip, two legs with knees, and muscles from hip to foot and leg to leg.
    "Two legs": plan([[0, 1.05], [0.1, 0.55], [-0.12, 0], [-0.1, 0.5], [0.22, 0], [0, 1.5]], [[0, 1], [1, 2], [0, 3], [3, 4], [0, 5]], [[0, 2], [0, 4], [1, 3], [5, 1], [5, 3], [2, 4]]),
    // A back on four legs, seen from the side as two pairs.
    "Four legs": plan([[-0.6, 0.75], [0.6, 0.75], [-0.75, 0], [-0.45, 0], [0.45, 0], [0.75, 0], [0, 1.0]], [[0, 1], [0, 6], [1, 6], [0, 2], [0, 3], [1, 4], [1, 5]], [[2, 3], [4, 5], [6, 3], [6, 4], [2, 1], [5, 0]], 1.4),
    // A row of triangles.
    Worm: plan([[-0.9, 0], [-0.6, 0.35], [-0.3, 0], [0, 0.35], [0.3, 0], [0.6, 0.35], [0.9, 0]], [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6]], [[0, 2], [1, 3], [2, 4], [3, 5], [4, 6]]),
    // One springy leg under a weight.
    Hopper: plan([[0, 0], [0.25, 0.5], [0, 1.0], [-0.35, 1.25], [0.35, 1.25]], [[0, 1], [1, 2], [2, 3], [2, 4], [3, 4]], [[0, 2], [1, 4], [1, 3], [0, 3]], 1.6),
  };
})();
