// Gradient descent through the light: guess a glass, look at the picture it
// makes, and ask of every point of the surface which way to move to make
// the picture better (inverse rendering, as in Papas et al., 2011, and
// differentiable renderers since).
//
// Forwards: slopes from heights, rays by Snell's law, each ray's light
// shared between the four pixels round where it lands, the wall blurred.
// The loss is the sum of squared differences from the picture. Backwards,
// each step's derivative in turn (this is back-propagation, by hand):
//
//   wall → landing points → slopes → heights.
//
// The raw gradient would move each point on its own and make gravel. It is
// passed through ∇⁻² first (a Sobolev gradient), which turns "move this ray
// left" into a smooth bulge, and given momentum. The blur starts wide and
// narrows, so that light finds features it is nowhere near.

import { bend, blur, EDGE, ETA, M, N, poisson, slopes, trace, WALL } from "../shared/optics.ts";
import type { Solver } from "../shared/solver.ts";

/** Rays through each square of glass, per side. */
const RAYS = 2;
/** Rounds at each blur before it narrows. */
const STAGE = 10;

export class Descent implements Solver {
  readonly h = new Float64Array(M * M);
  rounds = 0;
  loss = 0;
  private g: Float32Array;
  private D: number;
  private pace: number;
  private floor: number;
  private sigma = 14;
  private rate = Infinity;
  private aim = new Float32Array(WALL * WALL);
  private wall = new Float32Array(WALL * WALL);
  private sx = new Float64Array(M * M);
  private sy = new Float64Array(M * M);
  private px = new Float64Array(M * M);
  private py = new Float64Array(M * M);
  private gx = new Float64Array(M * M);
  private gy = new Float64Array(M * M);
  private gh = new Float64Array(M * M);
  private step = new Float64Array(M * M);
  private speed = new Float64Array(M * M);

  /** `floor`: the blur (pixels) it stops narrowing at. */
  constructor(g: Float32Array, D: number, pace: number, floor = 0.7) {
    this.g = g;
    this.D = D;
    this.pace = pace;
    this.floor = floor;
  }

  /** The loss of the present glass, with the gradient left in `gh`. */
  gradient(): Float64Array {
    const { h, sx, sy, px, py, gx, gy, gh, wall, aim, D } = this;
    slopes(h, sx, sy);
    trace(h, sx, sy, D, px, py);
    const each = 1 / (RAYS * RAYS);
    // Visits every ray: its square's first corner, its place in the square and where it lands (wall pixels).
    const rays = (visit: (a: number, w0: number, w1: number, w2: number, w3: number, x: number, y: number) => void): void => {
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const a = j * M + i;
          for (let q = 0; q < RAYS; q++) {
            const v = (q + 0.5) / RAYS;
            for (let p = 0; p < RAYS; p++) {
              const u = (p + 0.5) / RAYS;
              const w0 = (1 - u) * (1 - v), w1 = u * (1 - v), w2 = (1 - u) * v, w3 = u * v;
              visit(a, w0, w1, w2, w3, (px[a]! * w0 + px[a + 1]! * w1 + px[a + M]! * w2 + px[a + M + 1]! * w3) * N + EDGE - 0.5, (py[a]! * w0 + py[a + 1]! * w1 + py[a + M]! * w2 + py[a + M + 1]! * w3) * N + EDGE - 0.5);
            }
          }
        }
      }
    };
    wall.fill(0);
    rays((_a, _0, _1, _2, _3, x, y) => {
      const cx = Math.floor(x), cy = Math.floor(y);
      if (cx < 0 || cy < 0 || cx >= WALL - 1 || cy >= WALL - 1) return;
      const fx = x - cx, fy = y - cy, c = cy * WALL + cx;
      wall[c] = wall[c]! + each * (1 - fx) * (1 - fy);
      wall[c + 1] = wall[c + 1]! + each * fx * (1 - fy);
      wall[c + WALL] = wall[c + WALL]! + each * (1 - fx) * fy;
      wall[c + WALL + 1] = wall[c + WALL + 1]! + each * fx * fy;
    });
    // The difference from the picture, both blurred; then blurred again, which is the blur's own derivative.
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) aim[(j + EDGE) * WALL + i + EDGE] = this.g[j * N + i]!;
    for (let j = 0; j < WALL; j++) for (let i = 0; i < WALL; i++) if (i < EDGE || j < EDGE || i >= N + EDGE || j >= N + EDGE) aim[j * WALL + i] = 0;
    for (let k = 0; k < wall.length; k++) wall[k] = wall[k]! - aim[k]!;
    blur(wall, this.sigma);
    this.loss = 0;
    for (let k = 0; k < wall.length; k++) this.loss += wall[k]! ** 2;
    this.loss /= N * N;
    blur(wall, this.sigma);
    // Landing points: moving a ray moves its light between pixels.
    gx.fill(0);
    gy.fill(0);
    const scale = (2 * each * N) / (N * N);
    rays((a, w0, w1, w2, w3, x, y) => {
      const cx = Math.floor(x), cy = Math.floor(y);
      if (cx < 0 || cy < 0 || cx >= WALL - 1 || cy >= WALL - 1) return;
      const fx = x - cx, fy = y - cy, c = cy * WALL + cx;
      const e0 = wall[c]!, e1 = wall[c + 1]!, e2 = wall[c + WALL]!, e3 = wall[c + WALL + 1]!;
      const dx = scale * ((e1 - e0) * (1 - fy) + (e3 - e2) * fy);
      const dy = scale * ((e2 - e0) * (1 - fx) + (e3 - e1) * fx);
      gx[a] = gx[a]! + dx * w0; gx[a + 1] = gx[a + 1]! + dx * w1; gx[a + M] = gx[a + M]! + dx * w2; gx[a + M + 1] = gx[a + M + 1]! + dx * w3;
      gy[a] = gy[a]! + dy * w0; gy[a + 1] = gy[a + 1]! + dy * w1; gy[a + M] = gy[a + M]! + dy * w2; gy[a + M + 1] = gy[a + M + 1]! + dy * w3;
    });
    // Slopes: p = x + (D − h) k(s²) s, so dp/ds = (D − h) (k I + 2 k' s sᵀ). Then heights, by the transpose of the central differences.
    gh.fill(0);
    for (let j = 0; j < M; j++) {
      for (let i = 0; i < M; i++) {
        const k = j * M + i;
        const a = sx[k]!, b = sy[k]!;
        const s2 = a * a + b * b;
        const q = bend(s2);
        const dq = (bend(s2 + 1e-5) - q) / 1e-5;
        const depth = D - h[k]!;
        const along = a * gx[k]! + b * gy[k]!;
        const ga = depth * (q * gx[k]! + 2 * dq * a * along);
        const gb = depth * (q * gy[k]! + 2 * dq * b * along);
        gh[k] = gh[k]! - q * along;
        if (i > 0 && i < N) {
          gh[k + 1] = gh[k + 1]! + ga * (N / 2);
          gh[k - 1] = gh[k - 1]! - ga * (N / 2);
        }
        if (j > 0 && j < N) {
          gh[k + M] = gh[k + M]! + gb * (N / 2);
          gh[k - M] = gh[k - M]! - gb * (N / 2);
        }
      }
    }
    return gh;
  }

  iterate(): void {
    const { h, gh, step, speed } = this;
    // Sharpen every few rounds; the loss under a new blur is not comparable with the old one's.
    const sharpen = this.rounds > 0 && this.rounds % STAGE === 0 && this.sigma > this.floor;
    if (sharpen) this.sigma = Math.max(this.floor, this.sigma * 0.72);
    const before = sharpen ? 0 : this.loss;
    this.gradient();
    poisson(gh, step); // ∇⁻² is negative, so adding it goes downhill
    // The furthest a unit step would throw any ray, in pixels: no round may
    // move light further than a share of the blur, beyond which the gradient
    // knows nothing.
    let far = 1e-30;
    for (let k = M + 1; k < h.length - M - 1; k++) far = Math.max(far, Math.abs(step[k + 1]! - step[k - 1]!), Math.abs(step[k + M]! - step[k - M]!));
    far *= (N / 2) * this.D * (ETA - 1) * N;
    // A round that made things worse was too bold: halve the pace and forget the momentum.
    if (before > 0 && this.loss > before * 1.001) {
      this.rate *= 0.5;
      speed.fill(0);
    } else this.rate *= 1.15;
    const most = (0.25 * this.pace * this.sigma) / far;
    this.rate = Math.min(this.rate, most);
    for (let k = 0; k < h.length; k++) {
      speed[k] = 0.8 * speed[k]! + this.rate * step[k]!;
      h[k] = h[k]! + speed[k]!;
    }
    this.rounds++;
  }
}
