// The vortex lattice method: a wing as a net of vortices.
//
// Air flowing round a thin wing behaves as if the wing were a sheet of
// little whirlwinds. Divide it into panels and lay a ring of vortex on each,
// strength unknown. The rings' winds add up everywhere by the Biot-Savart
// law; the one condition is that no air goes through the wing, so at one
// point of each panel (three quarters back, where a flat plate's flow comes
// out right) the wind, the rings and the panel's slope must cancel. That is
// one linear equation a panel. A vortex cannot end in the air, so whatever
// the last row carries trails off behind for ever: the wake.
//
// Then a vortex Γ across a wind V is pushed up with ρ V Γ a metre, and the
// wake's downwash tilts that push back a little: drag that comes from lift
// alone.
//
// Axes: x downwind, y along the span, z up. The wind has speed 1 and the air
// density 1; the ground, if any, is a mirror at z = 0.

export interface Shape {
  /** Span over mean chord, tip chord over root chord, sweep of the quarter-chord line and washout at the tip (degrees). */
  aspect: number;
  taper: number;
  sweep: number;
  washout: number;
  /** Degrees nose-up, and the flap: the back quarter of the chord over the inner 60% of the span, turned down. */
  attack: number;
  flap: number;
  /** Where the root's quarter chord is. */
  at: [number, number, number];
}
export const SPAN = 2;
export const ALONG = 4;
export const ACROSS = 28;

export interface Wing {
  shape: Shape;
  /** Corners of the panels, (ALONG + 1) × (ACROSS + 1), x y z each. */
  corners: Float64Array;
  /** Vortex rings' corners: the same, shifted a quarter of a panel back. */
  rings: Float64Array;
  /** Where each panel's condition holds, and its slope (radians nose-up). */
  points: Float64Array;
  slopes: Float64Array;
  area: number;
  /** Ring strengths, once solved. */
  gamma: Float64Array;
}

const at = (i: number, j: number): number => (i * (ACROSS + 1) + j) * 3;

export function build(shape: Shape): Wing {
  const n = (ALONG + 1) * (ACROSS + 1) * 3;
  const corners = new Float64Array(n);
  const rings = new Float64Array(n);
  const mean = SPAN / shape.aspect;
  const root = (2 * mean) / (1 + shape.taper);
  const tan = Math.tan((shape.sweep * Math.PI) / 180);
  for (let j = 0; j <= ACROSS; j++) {
    // Panels crowd towards the tips, where the lift falls away fastest.
    const y = (-Math.cos((Math.PI * j) / ACROSS) * SPAN) / 2;
    const s = Math.abs(y) / (SPAN / 2);
    const c = root * (1 + (shape.taper - 1) * s);
    const front = shape.at[0] + Math.abs(y) * tan - c / 4;
    for (let i = 0; i <= ALONG; i++) {
      corners.set([front + (c * i) / ALONG, shape.at[1] + y, shape.at[2]], at(i, j));
      rings.set([front + (c * (i + 0.25)) / ALONG, shape.at[1] + y, shape.at[2]], at(i, j));
    }
  }
  const points = new Float64Array(ALONG * ACROSS * 3);
  const slopes = new Float64Array(ALONG * ACROSS);
  let area = 0;
  for (let i = 0; i < ALONG; i++) {
    for (let j = 0; j < ACROSS; j++) {
      const k = i * ACROSS + j;
      const ya = corners[at(i, j) + 1]!;
      const yb = corners[at(i, j + 1) + 1]!;
      const front = (corners[at(i, j)]! + corners[at(i, j + 1)]!) / 2;
      const back = (corners[at(i + 1, j)]! + corners[at(i + 1, j + 1)]!) / 2;
      const y = (ya + yb) / 2;
      points.set([front + 0.75 * (back - front), y, shape.at[2]], k * 3);
      area += (back - front) * (yb - ya);
      const s = Math.abs(y - shape.at[1]) / (SPAN / 2);
      let angle = shape.attack - shape.washout * s;
      if (i === ALONG - 1 && s < 0.6) angle += shape.flap;
      slopes[k] = (angle * Math.PI) / 180;
    }
  }
  return { shape, corners, rings, points, slopes, area, gamma: new Float64Array(ALONG * ACROSS) };
}

const v = new Float64Array(3);
/** Adds to `v` the wind at (px, py, pz) of a straight piece of vortex from a to b, times `g`. */
function piece(px: number, py: number, pz: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, g: number): void {
  const x1 = px - ax, y1 = py - ay, z1 = pz - az;
  const x2 = px - bx, y2 = py - by, z2 = pz - bz;
  const cx = y1 * z2 - z1 * y2, cy = z1 * x2 - x1 * z2, cz = x1 * y2 - y1 * x2;
  const c2 = cx * cx + cy * cy + cz * cz;
  if (c2 < 1e-12) return;
  const l1 = Math.sqrt(x1 * x1 + y1 * y1 + z1 * z1);
  const l2 = Math.sqrt(x2 * x2 + y2 * y2 + z2 * z2);
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const k = (g / (4 * Math.PI * c2)) * (dx * (x1 / l1 - x2 / l2) + dy * (y1 / l1 - y2 / l2) + dz * (z1 / l1 - z2 / l2));
  v[0] = v[0]! + k * cx;
  v[1] = v[1]! + k * cy;
  v[2] = v[2]! + k * cz;
}

/** How far the wake is followed. */
const WAKE = 60;

/** Adds the wind at a point of one ring of strength g (and, for the last row, its wake); `bound` false leaves out the parts that lie across the wind. `mirror` −1 is the ring's reflection in the ground. */
function ring(w: Wing, i: number, j: number, px: number, py: number, pz: number, g: number, bound: boolean, mirror: number): void {
  const r = w.rings;
  const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j), d = at(i + 1, j + 1);
  const m = mirror;
  const s = g * mirror;
  const last = i === ALONG - 1;
  // Front, right side, back, left side: round the ring. A mirror image turns the other way.
  if (bound) piece(px, py, pz, r[a]!, r[a + 1]!, m * r[a + 2]!, r[b]!, r[b + 1]!, m * r[b + 2]!, s);
  const far = r[d]! + WAKE;
  piece(px, py, pz, r[b]!, r[b + 1]!, m * r[b + 2]!, last ? far : r[d]!, r[d + 1]!, m * r[d + 2]!, s);
  if (bound && !last) piece(px, py, pz, r[d]!, r[d + 1]!, m * r[d + 2]!, r[c]!, r[c + 1]!, m * r[c + 2]!, s);
  piece(px, py, pz, last ? far : r[c]!, r[c + 1]!, m * r[c + 2]!, r[a]!, r[a + 1]!, m * r[a + 2]!, s);
}

/** Solves A x = b in place, by elimination with pivoting; b holds the answer. */
export function solve(A: Float64Array[], b: Float64Array): void {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r]![i]!) > Math.abs(A[p]![i]!)) p = r;
    [A[i], A[p]] = [A[p]!, A[i]!];
    [b[i], b[p]] = [b[p]!, b[i]!];
    const pivot = A[i]!;
    for (let r = i + 1; r < n; r++) {
      const row = A[r]!;
      const f = row[i]! / pivot[i]!;
      if (f === 0) continue;
      for (let c = i; c < n; c++) row[c] = row[c]! - f * pivot[c]!;
      b[r] = b[r]! - f * b[i]!;
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i]!;
    for (let c = i + 1; c < n; c++) s -= A[i]![c]! * b[c]!;
    b[i] = s / A[i]![i]!;
  }
}

/** Finds every ring's strength so that no air goes through any wing. */
export function settle(wings: Wing[], ground: boolean): void {
  const per = ALONG * ACROSS;
  const n = per * wings.length;
  const A = Array.from({ length: n }, () => new Float64Array(n));
  const b = new Float64Array(n);
  wings.forEach((w, p) => {
    for (let k = 0; k < per; k++) {
      const [x, y, z] = [w.points[k * 3]!, w.points[k * 3 + 1]!, w.points[k * 3 + 2]!];
      const s = w.slopes[k]!;
      const row = A[p * per + k]!;
      wings.forEach((o, q) => {
        for (let i = 0; i < ALONG; i++) {
          for (let j = 0; j < ACROSS; j++) {
            v.fill(0);
            ring(o, i, j, x, y, z, 1, true, 1);
            if (ground) ring(o, i, j, x, y, z, 1, true, -1);
            // Along the panel's normal, (sin slope, 0, cos slope).
            row[q * per + i * ACROSS + j] = v[0]! * Math.sin(s) + v[2]! * Math.cos(s);
          }
        }
      });
      b[p * per + k] = -Math.sin(s);
    }
  });
  solve(A, b);
  wings.forEach((w, p) => w.gamma.set(b.subarray(p * per, (p + 1) * per)));
}

/** The wind at a point: the free stream and every vortex. `bound` as in `ring`, for the wing `own`. */
export function windAt(wings: Wing[], ground: boolean, x: number, y: number, z: number, own: Wing | null = null): [number, number, number] {
  v.fill(0);
  for (const w of wings) {
    for (let i = 0; i < ALONG; i++) {
      for (let j = 0; j < ACROSS; j++) {
        const g = w.gamma[i * ACROSS + j]!;
        ring(w, i, j, x, y, z, g, w !== own, 1);
        if (ground) ring(w, i, j, x, y, z, g, true, -1);
      }
    }
  }
  return [1 + v[0]!, v[1]!, v[2]!];
}

export interface Loads {
  /** Lift and lift-made drag over ½ ρ V² × area. */
  lift: number;
  drag: number;
  /** Along the span: place, and lift a metre over ½ ρ V² × mean chord. */
  y: number[];
  local: number[];
}

/** The push on a wing: each piece of bound vortex times the wind it stands in. */
export function loads(wings: Wing[], w: Wing, ground: boolean): Loads {
  let lift = 0;
  let drag = 0;
  const y: number[] = [];
  const local: number[] = [];
  for (let j = 0; j < ACROSS; j++) {
    let here = 0;
    const dy = w.rings[at(0, j + 1) + 1]! - w.rings[at(0, j) + 1]!;
    for (let i = 0; i < ALONG; i++) {
      const g = w.gamma[i * ACROSS + j]! - (i > 0 ? w.gamma[(i - 1) * ACROSS + j]! : 0);
      const a = at(i, j);
      const b = at(i, j + 1);
      const [u, , d] = windAt(wings, ground, (w.rings[a]! + w.rings[b]!) / 2, (w.rings[a + 1]! + w.rings[b + 1]!) / 2, w.shape.at[2], w);
      here += u * g;
      lift += u * g * dy;
      drag -= d * g * dy;
    }
    y.push((w.rings[at(0, j) + 1]! + w.rings[at(0, j + 1) + 1]!) / 2);
    local.push((2 * here) / (w.area / SPAN));
  }
  return { lift: (2 * lift) / w.area, drag: (2 * drag) / w.area, y, local };
}

/** One of the threads the wake is drawn with: where it is at each distance behind the wing, and how strong a vortex it is. */
export interface Thread {
  strength: number;
  points: Float32Array;
}

/**
 * The wake as it really goes: every thread is blown about by all the others,
 * and the sheet rolls up into two tight whirls behind the tips. Followed
 * downwind a slice at a time, as if the vortices were endless and straight.
 */
export function rollUp(w: Wing, ground: boolean, slices: number, length: number): Thread[] {
  const n = ACROSS + 1;
  const total = (j: number): number => (j < 0 || j >= ACROSS ? 0 : w.gamma[(ALONG - 1) * ACROSS + j]!);
  // Each trailing thread runs downwind along the rings' sides: the ring on its left goes down it, the one on its right comes back up.
  const threads = Array.from({ length: n }, (_, j) => ({ strength: total(j - 1) - total(j), points: new Float32Array((slices + 1) * 3) }));
  let y = Float64Array.from({ length: n }, (_, j) => w.corners[at(ALONG, j) + 1]!);
  let z = new Float64Array(n).fill(w.shape.at[2]);
  const x0 = Float64Array.from({ length: n }, (_, j) => w.corners[at(ALONG, j)]!);
  const core = 0.0016;
  const speed = (ys: Float64Array, zs: Float64Array): [Float64Array, Float64Array] => {
    const vy = new Float64Array(n);
    const vz = new Float64Array(n);
    for (let a = 0; a < n; a++) {
      for (let b = 0; b < n; b++) {
        const g = threads[b]!.strength / (2 * Math.PI);
        for (const m of ground ? [1, -1] : [1]) {
          if (a === b && m === 1) continue;
          const dy = ys[a]! - ys[b]!;
          const dz = zs[a]! - m * zs[b]!;
          const k = (m * g) / (dy * dy + dz * dz + core);
          // A thread that trails downwind with strength g turns the air about it like this.
          vy[a] = vy[a]! - k * dz;
          vz[a] = vz[a]! + k * dy;
        }
      }
    }
    return [vy, vz];
  };
  const dt = length / slices;
  for (let s = 0; s <= slices; s++) {
    for (let j = 0; j < n; j++) threads[j]!.points.set([x0[j]! + s * dt, y[j]!, z[j]!], s * 3);
    const [a, b] = speed(y, z);
    const [c, d] = speed(y.map((v, i) => v + (dt / 2) * a[i]!), z.map((v, i) => v + (dt / 2) * b[i]!));
    y = y.map((v, i) => v + dt * c[i]!);
    z = z.map((v, i) => (ground ? Math.max(0.01, v + dt * d[i]!) : v + dt * d[i]!));
  }
  return threads;
}
