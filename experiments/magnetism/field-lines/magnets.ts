// Magnets and wires seen end-on: the field they make, and the push and turn
// they give each other. Two dimensions, everything endless into the page.
//
// A bar magnetised along its length behaves as if its two end faces were
// painted with opposite "poles". A strip of poles has a field with a closed
// form (a logarithm along the strip, an angle across it), so the field of a
// bar is exact, inside and out. A wire's field circles it, μ₀ I / 2π r.

export type Kind = "magnet" | "wire" | "iron";
export interface Thing {
  kind: Kind;
  x: number;
  y: number;
  /** Which way north points (radians), and half the length and half the width. */
  turn: number;
  long: number;
  wide: number;
  /** Magnetisation (T), or a wire's current as the field it makes 1 unit away (T); negative flows into the page. */
  strength: number;
}

/** Adds the field at (x, y) of a strip of poles of density s from (ax, ay) to (bx, by) to `out`. */
function strip(x: number, y: number, ax: number, ay: number, bx: number, by: number, s: number, out: [number, number]): void {
  const dx = bx - ax;
  const dy = by - ay;
  const L = Math.hypot(dx, dy);
  const tx = dx / L;
  const ty = dy / L;
  const u = (x - ax) * tx + (y - ay) * ty;
  const v = -(x - ax) * ty + (y - ay) * tx;
  const k = s / (2 * Math.PI);
  const along = (k / 2) * Math.log((u * u + v * v + 1e-9) / ((u - L) ** 2 + v * v + 1e-9));
  // The angle the strip fills, seen from the point; its sign is the side the point is on.
  const side = Math.abs(v) < 1e-9 ? 1e-9 : v;
  const across = k * (Math.atan(u / side) - Math.atan((u - L) / side));
  out[0] += along * tx - across * ty;
  out[1] += along * ty + across * tx;
}

/** The field H of one thing's poles (B outside it), added to `out`. */
export function pull(t: Thing, x: number, y: number, out: [number, number]): void {
  if (t.kind === "wire") {
    const dx = x - t.x;
    const dy = y - t.y;
    const r2 = Math.max(dx * dx + dy * dy, t.wide * t.wide);
    out[0] += (-t.strength * dy) / r2;
    out[1] += (t.strength * dx) / r2;
    return;
  }
  const c = Math.cos(t.turn);
  const s = Math.sin(t.turn);
  for (const end of [1, -1]) {
    const mx = t.x + end * t.long * c;
    const my = t.y + end * t.long * s;
    // From one corner of the face to the other, so that its normal side is the outside.
    strip(x, y, mx + t.wide * s * end, my - t.wide * c * end, mx - t.wide * s * end, my + t.wide * c * end, end * t.strength, out);
  }
}
export function inside(t: Thing, x: number, y: number): boolean {
  if (t.kind === "wire") return (x - t.x) ** 2 + (y - t.y) ** 2 < t.wide * t.wide;
  const c = Math.cos(t.turn);
  const s = Math.sin(t.turn);
  const dx = x - t.x;
  const dy = y - t.y;
  return Math.abs(dx * c + dy * s) < t.long && Math.abs(-dx * s + dy * c) < t.wide;
}
/** The field B: the poles' and wires', plus the magnetisation inside a bar. */
export function field(all: Thing[], x: number, y: number): [number, number] {
  const out: [number, number] = [0, 0];
  for (const t of all) {
    pull(t, x, y, out);
    if (t.kind !== "wire" && inside(t, x, y)) {
      out[0] += t.strength * Math.cos(t.turn);
      out[1] += t.strength * Math.sin(t.turn);
    }
  }
  return out;
}

/** The push on thing `i` from all the others, and the turn about its middle: poles in a field, or a current across one. */
export function force(all: Thing[], i: number): { fx: number; fy: number; torque: number } {
  const t = all[i]!;
  const rest = all.filter((_, k) => k !== i);
  let fx = 0;
  let fy = 0;
  let torque = 0;
  const outside = (x: number, y: number): [number, number] => {
    const out: [number, number] = [0, 0];
    for (const o of rest) pull(o, x, y, out);
    return out;
  };
  if (t.kind === "wire") {
    const [bx, by] = outside(t.x, t.y);
    // I × B, in the same units as the poles' push: a wire of strength k carries 2π k.
    return { fx: -2 * Math.PI * t.strength * by, fy: 2 * Math.PI * t.strength * bx, torque: 0 };
  }
  const c = Math.cos(t.turn);
  const s = Math.sin(t.turn);
  const n = 8;
  for (const end of [1, -1]) {
    for (let k = 0; k < n; k++) {
      const w = ((k + 0.5) / n) * 2 - 1;
      const x = t.x + end * t.long * c - w * t.wide * s;
      const y = t.y + end * t.long * s + w * t.wide * c;
      const [bx, by] = outside(x, y);
      const q = (end * t.strength * 2 * t.wide) / n;
      fx += q * bx;
      fy += q * by;
      torque += (x - t.x) * q * by - (y - t.y) * q * bx;
    }
  }
  return { fx, fy, torque };
}

/** Magnetises pieces of iron: each takes on the field at its middle, the others' included, a few times over until they agree. */
export function soften(all: Thing[]): void {
  for (let round = 0; round < 6; round++) {
    all.forEach((t, i) => {
      if (t.kind !== "iron") return;
      const out: [number, number] = [0, 0];
      all.forEach((o, k) => k !== i && pull(o, t.x, t.y, out));
      const b = Math.hypot(...out);
      // Several times the field that is there, but iron can only hold so much (about 2 T).
      const want = 1.6 * Math.tanh((5 * b) / 1.6);
      const turn = Math.atan2(out[1], out[0]);
      // Iron is easier to magnetise along its length.
      const along = Math.cos(turn - t.turn);
      if (along < 0) t.turn += Math.PI;
      t.strength = t.strength + (want * Math.abs(along) - t.strength) * 0.6;
    });
  }
}
