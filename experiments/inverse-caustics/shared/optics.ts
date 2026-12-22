// Sunlight through a sheet of glass onto a wall.
//
// The glass is a square, 1 unit wide (say 20 cm). Light arrives straight on,
// goes in through its flat face without bending, and leaves through the
// sculpted one: a height field h on N × N squares (heights kept at their
// (N + 1)² corners), bulging towards a wall D away. There each ray bends by
// Snell's law. With the surface's slope s = ∇h and its normal
// m = (−s, 1) / √(1 + s²), the ray leaves along
//
//   t = η i + (cos θt − η cos θi) m,
//
// and lands at x + (D − h) t_xy / t_z. For gentle slopes that is close to
// x + D (η − 1) ∇h: the wall sees the glass's slopes, D (η − 1) times over.

/** Squares along the glass, and corners. */
export const N = 128;
export const M = N + 1;
/** Pixels across the wall's picture: the glass's own width, and a margin on each side for light that strays. */
export const EDGE = 16;
export const WALL = N + 2 * EDGE;
/** Refractive index of the glass (acrylic and crown glass are both near it). */
export const ETA = 1.5;

/** How far sideways a ray goes per unit of depth, over the slope: k in t_xy / t_z = k s. Zero when the light is trapped inside. */
export function bend(s2: number): number {
  const L = Math.sqrt(1 + s2);
  const ci = 1 / L;
  const sin2 = ETA * ETA * (1 - ci * ci);
  if (sin2 >= 1) return 0;
  const c = Math.sqrt(1 - sin2) - ETA * ci;
  return -c / (L * ETA + c);
}

/** Slopes at the corners: central differences, and zero across the rim, so that the glass's edge lights the picture's edge. */
export function slopes(h: Float64Array, sx: Float64Array, sy: Float64Array): void {
  for (let j = 0; j < M; j++) {
    for (let i = 0; i < M; i++) {
      const k = j * M + i;
      sx[k] = i === 0 || i === N ? 0 : (h[k + 1]! - h[k - 1]!) * (N / 2);
      sy[k] = j === 0 || j === N ? 0 : (h[k + M]! - h[k - M]!) * (N / 2);
    }
  }
}

/** Where the light through each corner lands. */
export function trace(h: Float64Array, sx: Float64Array, sy: Float64Array, D: number, px: Float64Array, py: Float64Array): void {
  for (let j = 0; j < M; j++) {
    for (let i = 0; i < M; i++) {
      const k = j * M + i;
      const a = sx[k]!;
      const b = sy[k]!;
      const r = (D - h[k]!) * bend(a * a + b * b);
      px[k] = i / N + r * a;
      py[k] = j / N + r * b;
    }
  }
}

/**
 * The light on the wall: each square of glass carries 1/N² of it, spread
 * over the patch its corners light. The patch is filled with as many small
 * splats as it needs to leave no gaps. Brightness 1 is what flat glass gives.
 */
export function shine(px: Float64Array, py: Float64Array, out: Float32Array): void {
  out.fill(0);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const a = j * M + i;
      const x0 = px[a]!, x1 = px[a + 1]!, x2 = px[a + M]!, x3 = px[a + M + 1]!;
      const y0 = py[a]!, y1 = py[a + 1]!, y2 = py[a + M]!, y3 = py[a + M + 1]!;
      const wide = Math.max(Math.abs(x1 - x0) + Math.abs(y1 - y0), Math.abs(x3 - x2) + Math.abs(y3 - y2)) * N;
      const tall = Math.max(Math.abs(x2 - x0) + Math.abs(y2 - y0), Math.abs(x3 - x1) + Math.abs(y3 - y1)) * N;
      const nu = Math.min(10, Math.max(2, Math.ceil(wide * 1.4)));
      const nv = Math.min(10, Math.max(2, Math.ceil(tall * 1.4)));
      const e = 1 / (nu * nv);
      for (let q = 0; q < nv; q++) {
        const v = (q + 0.5) / nv;
        for (let p = 0; p < nu; p++) {
          const u = (p + 0.5) / nu;
          const x = ((x0 * (1 - u) + x1 * u) * (1 - v) + (x2 * (1 - u) + x3 * u) * v) * N + EDGE - 0.5;
          const y = ((y0 * (1 - u) + y1 * u) * (1 - v) + (y2 * (1 - u) + y3 * u) * v) * N + EDGE - 0.5;
          const gx = Math.floor(x);
          const gy = Math.floor(y);
          if (gx < 0 || gy < 0 || gx >= WALL - 1 || gy >= WALL - 1) continue;
          const fx = x - gx;
          const fy = y - gy;
          const c = gy * WALL + gx;
          out[c] = out[c]! + e * (1 - fx) * (1 - fy);
          out[c + 1] = out[c + 1]! + e * fx * (1 - fy);
          out[c + WALL] = out[c + WALL]! + e * (1 - fx) * fy;
          out[c + WALL + 1] = out[c + WALL + 1]! + e * fx * fy;
        }
      }
    }
  }
}

/** Blurs a WALL × WALL picture in place by a Gaussian of `sigma` pixels. */
export function blur(image: Float32Array, sigma: number, size = WALL): void {
  if (sigma < 0.2) return;
  const r = Math.ceil(sigma * 2.5);
  const w = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const sum = w.reduce((a, b) => a + b, 0);
  const line = new Float32Array(size);
  for (const [step, next] of [[1, size], [size, 1]] as const) {
    for (let j = 0; j < size; j++) {
      const at = j * next;
      for (let i = 0; i < size; i++) line[i] = image[at + i * step]!;
      for (let i = 0; i < size; i++) {
        let s = 0;
        for (let k = -r; k <= r; k++) {
          // Mirrored at the rim, so light is neither lost nor made.
          let q = i + k;
          if (q < 0) q = -q - 1;
          if (q >= size) q = 2 * size - 1 - q;
          s += w[k + r]! * line[q]!;
        }
        image[at + i * step] = s / sum;
      }
    }
  }
}

/** The sun is a disc about half a degree across, not a point, so everything on the wall is smeared by D times that: here as a Gaussian's sigma, in pixels (a disc of diameter d spreads like a Gaussian of d/4). */
export const sunBlur = (degrees: number, D: number): number => (D * Math.tan((degrees * Math.PI) / 180) * N) / 4;

/**
 * Solves ∇²u = r on the corners with no slope across the rim: turn r into
 * cosine waves, divide each by what the Laplacian does to it, turn back.
 * Matrix products do for the transforms: 129³ multiplications each, a few
 * milliseconds. r's average cannot be matched and is dropped.
 */
const COS = new Float64Array(M * M);
const LAMBDA = new Float64Array(M);
for (let k = 0; k < M; k++) {
  LAMBDA[k] = (2 * Math.cos((Math.PI * k) / N) - 2) * N * N;
  for (let i = 0; i < M; i++) COS[k * M + i] = Math.cos((Math.PI * i * k) / N) * (i === 0 || i === N ? 0.5 : 1);
}
const t1 = new Float64Array(M * M);
const t2 = new Float64Array(M * M);
/** out = the cosine transform of `a` along its rows, transposed (so twice does both directions). */
function cosines(a: Float64Array, out: Float64Array): void {
  for (let j = 0; j < M; j++) {
    const row = j * M;
    // Even and odd waves see the row's halves added and subtracted: half the work.
    for (let k = 0; k < M; k++) {
      const c = k * M;
      const sign = k & 1 ? -1 : 1;
      let s = a[row + N / 2]! * COS[c + N / 2]!;
      for (let i = 0; i < N / 2; i++) s += (a[row + i]! + sign * a[row + N - i]!) * COS[c + i]!;
      out[k * M + j] = s;
    }
  }
}
export function poisson(r: Float64Array, u: Float64Array): void {
  cosines(r, t1);
  cosines(t1, t2);
  for (let l = 0; l < M; l++) {
    for (let k = 0; k < M; k++) {
      const q = LAMBDA[k]! + LAMBDA[l]!;
      t2[l * M + k] = q === 0 ? 0 : (t2[l * M + k]! * 4) / (N * N * q);
    }
  }
  cosines(t2, t1);
  cosines(t1, u);
}

/** The height whose slopes come nearest to (sx, sy): ∇²h = ∂sx/∂x + ∂sy/∂y. What the slopes hold that no surface can (their curl) is lost here. */
const rhs = new Float64Array(M * M);
export function heights(sx: Float64Array, sy: Float64Array, h: Float64Array): void {
  for (let j = 0; j < M; j++) {
    for (let i = 0; i < M; i++) {
      const k = j * M + i;
      // Slopes are odd across the rim: mirrored with their sign changed.
      const r = i === N ? -sx[k - 1]! : sx[k + 1]!;
      const l = i === 0 ? -sx[k + 1]! : sx[k - 1]!;
      const t = j === N ? -sy[k - M]! : sy[k + M]!;
      const b = j === 0 ? -sy[k + M]! : sy[k - M]!;
      rhs[k] = (r - l + t - b) * (N / 2);
    }
  }
  poisson(rhs, h);
}

/** The glass that sends the light through each corner to (px, py): the slope Snell's law asks for there, then the surface that has those slopes. Two rounds, because where a ray leaves depends on the height. */
export function sculpt(px: Float64Array, py: Float64Array, D: number, h: Float64Array): void {
  const sx = new Float64Array(M * M);
  const sy = new Float64Array(M * M);
  for (let round = 0; round < 2; round++) {
    for (let j = 0; j < M; j++) {
      for (let i = 0; i < M; i++) {
        const k = j * M + i;
        const depth = D - h[k]!;
        const dx = px[k]! - i / N;
        const dy = py[k]! - j / N;
        const l = Math.hypot(dx, dy, depth);
        // The normal is along η i − t, so the slope is t_xy / (η − t_z).
        const q = 1 / l / (ETA - depth / l);
        sx[k] = dx * q;
        sy[k] = dy * q;
      }
    }
    heights(sx, sy, h);
  }
}
