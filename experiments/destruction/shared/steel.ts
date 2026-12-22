// Steel bars in the panel. Concrete cracks at a hundredth of a per cent of
// stretch and steel gives at a fifth of a per cent and then goes on
// stretching, so once a crack opens the bar across it carries everything:
// a spring up to its yield force, then a steady pull while it draws out,
// until it snaps. A tie does that between two pieces at the point where a
// bar crosses the edge they shared.

import { BAR, BARS_X, BARS_Y, MIDDLE } from "./materials.ts";
import type { Body, Piece } from "./pieces.ts";

export interface Tie {
  a: Piece;
  /** Null when the other end is in the frame. */
  b: Piece | null;
  /** The crossing in each body's own axes. */
  ra: [number, number];
  rb: [number, number];
  world: [number, number, number];
  /** How far the bar has drawn out for good (m). */
  drawn: number;
  snapped: boolean;
  /** Its force now (N). */
  force: number;
}

/** A tie wherever a bar crosses an edge between two pieces, or reaches the frame. */
export function ties(pieces: Piece[]): Tie[] {
  const out: Tie[] = [];
  pieces.forEach((p, i) => {
    const pts = p.cell.points;
    p.cell.edges.forEach((e, k) => {
      if (e.to >= 0 && e.to < i) return;
      const a = pts[k]!;
      const b = pts[(k + 1) % pts.length]!;
      const cross = (at: number, axis: 0 | 1): void => {
        if ((a[axis] - at) * (b[axis] - at) >= 0) return;
        const t = (at - a[axis]) / (b[axis] - a[axis]);
        const x = a[0] + (b[0] - a[0]) * t;
        const y = a[1] + (b[1] - a[1]) * t;
        const q = e.to >= 0 ? pieces[e.to]! : null;
        out.push({
          a: p,
          b: q,
          ra: [x - p.cell.centre[0], y - p.cell.centre[1]],
          rb: q ? [x - q.cell.centre[0], y - q.cell.centre[1]] : [0, 0],
          world: [x, y + MIDDLE, 0],
          drawn: 0,
          snapped: false,
          force: 0,
        });
      };
      for (const x of BARS_X) cross(x, 0);
      for (const y of BARS_Y) cross(y, 1);
    });
  });
  return out;
}

const arm = (b: Body, r: [number, number]): [number, number, number] => [b.R[0]! * r[0] + b.R[1]! * r[1], b.R[3]! * r[0] + b.R[4]! * r[1], b.R[6]! * r[0] + b.R[7]! * r[1]];

/** The two ends of a tie in the world. */
export function ends(t: Tie): [[number, number, number], [number, number, number]] {
  const ra = arm(t.a, t.ra);
  const pa: [number, number, number] = [t.a.x[0]! + ra[0], t.a.x[1]! + ra[1], t.a.x[2]! + ra[2]];
  if (!t.b) return [pa, t.world];
  const rb = arm(t.b, t.rb);
  return [pa, [t.b.x[0]! + rb[0], t.b.x[1]! + rb[1], t.b.x[2]! + rb[2]]];
}

/** Pulls every tie for one step of dt; returns the energy the steel took by stretching for good (J). */
export function pull(list: Tie[], dt: number): number {
  let work = 0;
  for (const t of list) {
    if (t.snapped || (t.a.held && (!t.b || t.b.held))) {
      t.force = 0;
      continue;
    }
    const ra = arm(t.a, t.ra);
    const [pa, pb] = ends(t);
    const d = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
    const l = Math.hypot(d[0]!, d[1]!, d[2]!);
    if (l < 1e-7) continue;
    let f = BAR.stiffness * Math.max(0, l - t.drawn);
    if (f > BAR.yield) {
      const more = (f - BAR.yield) / BAR.stiffness;
      t.drawn += more;
      work += BAR.yield * more;
      f = BAR.yield;
      if (t.drawn > BAR.snap) t.snapped = true;
    }
    t.force = f;
    // A little damping along the bar, so what hangs from it comes to rest.
    const rb = t.b ? arm(t.b, t.rb) : ra;
    const n = [d[0]! / l, d[1]! / l, d[2]! / l];
    let rate = 0;
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      const k = (i + 2) % 3;
      rate += n[i]! * ((t.b ? t.b.v[i]! + t.b.w[j]! * rb[k]! - t.b.w[k]! * rb[j]! : 0) - (t.a.v[i]! + t.a.w[j]! * ra[k]! - t.a.w[k]! * ra[j]!));
    }
    f = Math.max(0, f + 120 * rate);
    const push = [n[0]! * f * dt, n[1]! * f * dt, n[2]! * f * dt];
    t.a.push(push, ra);
    t.b?.push(push, rb, -1);
  }
  return work;
}
