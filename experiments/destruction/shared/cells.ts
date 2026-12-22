// Cutting the panel into Voronoi cells: each seed owns the points nearer to
// it than to any other seed. A cell starts as the whole panel and is cut by
// the line halfway to each other seed; what is left is a convex polygon.
// Remembering which seed made each cut gives the neighbours, and the length
// of the edge they share.

import { random } from "./kit.ts";
import { HEIGHT, WIDTH } from "./materials.ts";

export interface Edge {
  /** The cell across this edge, or −1 for the panel's rim. */
  to: number;
  length: number;
  mid: [number, number];
  /** Outward unit normal. */
  normal: [number, number];
}
export interface Cell {
  /** Corners, anticlockwise, about the panel's middle. */
  points: [number, number][];
  edges: Edge[];
  area: number;
  centre: [number, number];
}

/** The cells of `seeds`, measured with x shrunk by `grain` (so cells come out longer along x). */
export function voronoi(seeds: [number, number][], grain = 1): Cell[] {
  const sx = 1 / Math.sqrt(grain);
  const sy = Math.sqrt(grain);
  const s = seeds.map(([x, y]) => [x * sx, y * sy] as [number, number]);
  const w = (WIDTH / 2) * sx;
  const h = (HEIGHT / 2) * sy;
  return s.map(([x, y], i) => {
    let points: [number, number][] = [[-w, -h], [w, -h], [w, h], [-w, h]];
    let owner = [-1, -1, -1, -1]; // who made the edge that starts at each corner
    const order = s.map((q, j) => [j, (q[0] - x) ** 2 + (q[1] - y) ** 2] as const).filter(([j]) => j !== i).sort((a, b) => a[1] - b[1]);
    for (const [j, d2] of order) {
      // Seeds further than twice the cell's reach cannot cut it.
      let reach = 0;
      for (const p of points) reach = Math.max(reach, (p[0] - x) ** 2 + (p[1] - y) ** 2);
      if (d2 > 4 * reach) break;
      const nx = s[j]![0] - x;
      const ny = s[j]![1] - y;
      const c = nx * (x + nx / 2) + ny * (y + ny / 2);
      const side = points.map((p) => nx * p[0] + ny * p[1] - c);
      if (side.every((v) => v <= 0)) continue;
      const next: [number, number][] = [];
      const made: number[] = [];
      for (let k = 0; k < points.length; k++) {
        const m = (k + 1) % points.length;
        const a = side[k]!;
        const b = side[m]!;
        const cut = (): [number, number] => {
          const t = a / (a - b);
          return [points[k]![0] + (points[m]![0] - points[k]![0]) * t, points[k]![1] + (points[m]![1] - points[k]![1]) * t];
        };
        if (a <= 0) {
          next.push(points[k]!);
          made.push(owner[k]!);
          if (b > 0) {
            next.push(cut());
            made.push(j);
          }
        } else if (b <= 0) {
          next.push(cut());
          made.push(owner[k]!);
        }
      }
      points = next;
      owner = made;
    }
    return finish(points.map(([px, py]) => [px / sx, py / sy]), owner);
  });
}

function finish(points: [number, number][], owner: number[]): Cell {
  let area = 0;
  let cx = 0;
  let cy = 0;
  const n = points.length;
  for (let k = 0; k < n; k++) {
    const a = points[k]!;
    const b = points[(k + 1) % n]!;
    const c = a[0] * b[1] - a[1] * b[0];
    area += c / 2;
    cx += ((a[0] + b[0]) * c) / 6;
    cy += ((a[1] + b[1]) * c) / 6;
  }
  const edges = points.map((a, k) => {
    const b = points[(k + 1) % n]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const length = Math.hypot(dx, dy);
    return { to: owner[k]!, length, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as [number, number], normal: [dy / (length || 1), -dx / (length || 1)] as [number, number] };
  });
  return { points, edges, area, centre: [cx / area, cy / area] };
}

/** Seeds spread evenly (each the best of a few random tries: "best candidate" sampling). */
export function even(count: number, seed: number, grain = 1): [number, number][] {
  const rand = random(seed);
  const out: [number, number][] = [];
  for (let i = 0; i < count; i++) {
    let best: [number, number] = [0, 0];
    let far = -1;
    for (let t = 0; t < 12; t++) {
      const p: [number, number] = [(rand() - 0.5) * WIDTH, (rand() - 0.5) * HEIGHT];
      let near = Infinity;
      for (const q of out) near = Math.min(near, (p[0] - q[0]) ** 2 / grain + (p[1] - q[1]) ** 2 * grain);
      if (near > far) {
        far = near;
        best = p;
      }
    }
    out.push(best);
  }
  return out;
}

/** Seeds crowded round a point: rings that grow outwards, as glass shatters round a hit. */
export function around(count: number, at: [number, number], seed: number): [number, number][] {
  const rand = random(seed);
  const out: [number, number][] = [];
  while (out.length < count) {
    // Radii spread as r^2.2 of a uniform number: small, dense pieces near the hit.
    const r = 0.02 + 2.4 * rand() ** 2.2;
    const spokes = 14;
    const a = ((Math.floor(rand() * spokes) + 0.5 + (rand() - 0.5) * 0.7) / spokes) * 2 * Math.PI;
    const p: [number, number] = [at[0] + r * Math.cos(a), at[1] + r * Math.sin(a)];
    if (Math.abs(p[0]) < WIDTH / 2 && Math.abs(p[1]) < HEIGHT / 2) out.push(p);
  }
  return out;
}
