// The scalar field every Isosurfaces algorithm draws the zero surface of:
// negative inside, positive outside, and (nearly) the distance to the
// surface, so a ray can step by it (sphere tracing) and a mesher can
// interpolate it between grid samples. Three shapes:
//
// - Blobs: five spheres drifting on Lissajous paths, merged with a smooth
//   minimum, so they flow into each other like metaballs. Smooth everywhere.
// - Machined part: a box cut by a sphere and drilled through along all three
//   axes (constructive solid geometry: max for "and", min for "or"). Flat
//   faces meeting at sharp edges and corners, which a mesher has to
//   reproduce from samples that never land on them. It turns slowly, so its
//   edges are never lined up with the grid.
// - Gyroid: a thin, triply periodic shell, cut to a ball. Its wall
//   thickness breathes; where a wall is thinner than a grid cell, the
//   samples can miss it entirely.
//
// The same formulas are in field.glsl (for sphere tracing). Keep the two in
// step.

export const SHAPES = ["Blobs", "Machined part", "Gyroid"] as const;

/** A field: the value at a point. */
export type Field = (x: number, y: number, z: number) => number;

/** The grid covers -HALF..HALF on every axis; every shape fits inside. */
export const HALF = 1.2;

/** Blobs: radius, and per axis an amplitude, a rate and a phase. */
const BLOBS: { r: number; a: readonly number[]; w: readonly number[]; p: readonly number[] }[] = [
  { r: 0.42, a: [0.45, 0.3, 0.4], w: [0.7, 0.9, 0.5], p: [0.0, 1.0, 2.0] },
  { r: 0.36, a: [0.4, 0.45, 0.3], w: [0.6, 0.4, 0.8], p: [2.1, 0.3, 4.0] },
  { r: 0.33, a: [0.35, 0.4, 0.45], w: [0.9, 0.7, 0.6], p: [4.2, 2.5, 1.1] },
  { r: 0.3, a: [0.45, 0.25, 0.4], w: [0.5, 1.1, 0.7], p: [1.3, 4.4, 3.3] },
  { r: 0.28, a: [0.3, 0.45, 0.35], w: [1.0, 0.6, 0.9], p: [5.0, 1.7, 5.6] },
];
/** How far apart two surfaces start to merge (the smooth minimum's width). */
const SMOOTH = 0.35;

/** Polynomial smooth minimum (Quilez): min(a, b), rounded over a width k. */
function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** The machined part: box half-size, the sphere that trims it, the holes. */
const BOX = 0.72;
const BALL = 1.1;
const HOLE = 0.34;

/** Rotation of the part at time t: about a tilted axis, starting off-grid. */
function partRotation(t: number): number[] {
  const len = Math.hypot(1, 2, 0.5);
  const [ux, uy, uz] = [1 / len, 2 / len, 0.5 / len];
  const angle = 0.4 + 0.25 * t;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const k = 1 - c;
  // Rows of the rotation matrix (Rodrigues).
  return [
    c + ux * ux * k, ux * uy * k - uz * s, ux * uz * k + uy * s,
    uy * ux * k + uz * s, c + uy * uy * k, uy * uz * k - ux * s,
    uz * ux * k - uy * s, uz * uy * k + ux * s, c + uz * uz * k,
  ];
}

/** The gyroid's period and its wall's half-thickness at time t. */
const PERIOD = 0.9;
export function gyroidHalfThickness(t: number): number {
  return 0.045 + 0.03 * Math.sin(0.5 * t);
}

/** The field for shape `shape` (an index into SHAPES) at time t. */
export function field(shape: number, t: number): Field {
  if (shape === 1) {
    // Into the part's own frame: the transpose of its rotation.
    const r = partRotation(t);
    return (x, y, z) => {
      const qx = r[0]! * x + r[3]! * y + r[6]! * z;
      const qy = r[1]! * x + r[4]! * y + r[7]! * z;
      const qz = r[2]! * x + r[5]! * y + r[8]! * z;
      // Box: the usual signed distance.
      const dx = Math.abs(qx) - BOX;
      const dy = Math.abs(qy) - BOX;
      const dz = Math.abs(qz) - BOX;
      const ox = Math.max(dx, 0);
      const oy = Math.max(dy, 0);
      const oz = Math.max(dz, 0);
      const box = Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(dx, dy, dz), 0);
      const ball = Math.sqrt(qx * qx + qy * qy + qz * qz) - BALL;
      // Three cylinders along the axes, through the middle.
      const holes = Math.sqrt(Math.min(qy * qy + qz * qz, qz * qz + qx * qx, qx * qx + qy * qy)) - HOLE;
      return Math.max(Math.max(box, ball), -holes);
    };
  }
  if (shape === 2) {
    const f = (2 * Math.PI) / PERIOD;
    const thickness = gyroidHalfThickness(t);
    return (x, y, z) => {
      const g = Math.sin(f * x) * Math.cos(f * y) + Math.sin(f * y) * Math.cos(f * z) + Math.sin(f * z) * Math.cos(f * x);
      // |g| over its typical slope is roughly the distance to the middle
      // of the wall.
      const shell = Math.abs(g) / (f * 1.5) - thickness;
      return Math.max(shell, Math.sqrt(x * x + y * y + z * z) - 1.05);
    };
  }
  // Blobs: centres for this moment, then the smooth minimum of the spheres.
  const centres = BLOBS.map((b) => [0, 1, 2].map((k) => b.a[k]! * Math.sin(b.w[k]! * t + b.p[k]!)));
  return (x, y, z) => {
    let d = Infinity;
    for (let i = 0; i < BLOBS.length; i++) {
      const c = centres[i]!;
      const dx = x - c[0]!;
      const dy = y - c[1]!;
      const dz = z - c[2]!;
      const s = Math.sqrt(dx * dx + dy * dy + dz * dz) - BLOBS[i]!.r;
      d = i === 0 ? s : smin(d, s, SMOOTH);
    }
    return d;
  };
}

/** The field's gradient by central differences (normals; dual contouring's
 * planes). Not normalised. */
export function gradient(f: Field, x: number, y: number, z: number, h = 1e-4): [number, number, number] {
  return [
    (f(x + h, y, z) - f(x - h, y, z)) / (2 * h),
    (f(x, y + h, z) - f(x, y - h, z)) / (2 * h),
    (f(x, y, z + h) - f(x, y, z - h)) / (2 * h),
  ];
}
