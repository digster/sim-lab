// Stable Fluids (Jos Stam, 1999; the grid solver from "Real-Time Fluid
// Dynamics for Games", 2003), for a rectangular box with walls.
//
// The state lives on a grid of cells: velocity (u, v) and three dye
// channels. Each step:
//   1. diffuse velocity (viscosity), implicitly, with Gauss-Seidel;
//   2. project: make the velocity divergence-free (incompressible);
//   3. advect velocity by itself, semi-Lagrangian: each cell takes the
//      value found by tracing backwards along the flow for one time step;
//   4. project again;
//   5. advect the dye by the velocity, and let it fade a little.
// Every operation is unconditionally stable: semi-Lagrangian advection
// only interpolates existing values, and the implicit solves damp rather
// than amplify, so any time step works (at the cost of numerical damping).

export class Fluid {
  /** A grid of `width` × `height` cells, plus a one-cell wall all around. */
  constructor(width, height) {
    this.w = width;
    this.h = height;
    const size = (width + 2) * (height + 2);
    this.u = new Float32Array(size);
    this.v = new Float32Array(size);
    this.u0 = new Float32Array(size);
    this.v0 = new Float32Array(size);
    this.dye = [0, 1, 2].map(() => new Float32Array(size));
    this.dye0 = new Float32Array(size);
    this.pressure = new Float32Array(size);
    this.divergence = new Float32Array(size);
  }

  /** Index of cell (i, j), with i in 0..w+1 and j in 0..h+1. */
  at(i, j) {
    return i + (this.w + 2) * j;
  }

  /** Adds velocity and dye (RGB in 0..1) around cell (x, y). */
  splat(x, y, du, dv, rgb, radius) {
    const r2 = radius * radius;
    for (let j = Math.max(1, Math.floor(y - radius)); j <= Math.min(this.h, Math.ceil(y + radius)); j++) {
      for (let i = Math.max(1, Math.floor(x - radius)); i <= Math.min(this.w, Math.ceil(x + radius)); i++) {
        const d2 = (i - x) ** 2 + (j - y) ** 2;
        if (d2 > r2) continue;
        const k = this.at(i, j);
        const fall = Math.exp(-d2 / (0.3 * r2));
        this.u[k] += du * fall;
        this.v[k] += dv * fall;
        for (let c = 0; c < 3; c++) this.dye[c][k] = Math.min(this.dye[c][k] + rgb[c] * fall, 4);
      }
    }
  }

  /**
   * Walls. `kind` 1: horizontal velocity (reflected at the left and right
   * walls), 2: vertical velocity (reflected at top and bottom), 0: a
   * scalar (copied, so nothing flows out).
   */
  boundary(kind, x) {
    const { w, h } = this;
    for (let i = 1; i <= h; i++) {
      x[this.at(0, i)] = kind === 1 ? -x[this.at(1, i)] : x[this.at(1, i)];
      x[this.at(w + 1, i)] = kind === 1 ? -x[this.at(w, i)] : x[this.at(w, i)];
    }
    for (let i = 1; i <= w; i++) {
      x[this.at(i, 0)] = kind === 2 ? -x[this.at(i, 1)] : x[this.at(i, 1)];
      x[this.at(i, h + 1)] = kind === 2 ? -x[this.at(i, h)] : x[this.at(i, h)];
    }
    x[this.at(0, 0)] = 0.5 * (x[this.at(1, 0)] + x[this.at(0, 1)]);
    x[this.at(0, h + 1)] = 0.5 * (x[this.at(1, h + 1)] + x[this.at(0, h)]);
    x[this.at(w + 1, 0)] = 0.5 * (x[this.at(w, 0)] + x[this.at(w + 1, 1)]);
    x[this.at(w + 1, h + 1)] = 0.5 * (x[this.at(w, h + 1)] + x[this.at(w + 1, h)]);
  }

  /** Gauss-Seidel solve of x = (x0 + a·Σneighbours(x)) / c. */
  relax(kind, x, x0, a, c, iterations) {
    const { w, h } = this;
    const stride = w + 2;
    for (let n = 0; n < iterations; n++) {
      for (let j = 1; j <= h; j++) {
        for (let i = 1; i <= w; i++) {
          const k = i + stride * j;
          x[k] = (x0[k] + a * (x[k - 1] + x[k + 1] + x[k - stride] + x[k + stride])) / c;
        }
      }
      this.boundary(kind, x);
    }
  }

  /** Implicit diffusion: (I − ν·dt·∇²) x = x0. Stable for any ν·dt. */
  diffuse(kind, x, x0, rate, dt, iterations) {
    const a = dt * rate * this.w * this.h;
    this.relax(kind, x, x0, a, 1 + 4 * a, iterations);
  }

  /**
   * Semi-Lagrangian advection: the value at each cell is the value of d0
   * found by tracing back along (u, v) for dt, bilinearly interpolated.
   */
  advect(kind, d, d0, u, v, dt) {
    const { w, h } = this;
    const dtx = dt * w;
    const dty = dt * h;
    for (let j = 1; j <= h; j++) {
      for (let i = 1; i <= w; i++) {
        const k = this.at(i, j);
        const x = Math.min(Math.max(i - dtx * u[k], 0.5), w + 0.5);
        const y = Math.min(Math.max(j - dty * v[k], 0.5), h + 0.5);
        const i0 = Math.floor(x);
        const j0 = Math.floor(y);
        const s = x - i0;
        const t = y - j0;
        d[k] =
          (1 - s) * ((1 - t) * d0[this.at(i0, j0)] + t * d0[this.at(i0, j0 + 1)]) +
          s * ((1 - t) * d0[this.at(i0 + 1, j0)] + t * d0[this.at(i0 + 1, j0 + 1)]);
      }
    }
    this.boundary(kind, d);
  }

  /**
   * Projection: subtract the gradient of a pressure field p chosen so the
   * result has no divergence. p solves the Poisson equation ∇²p = ∇·u
   * (Gauss-Seidel); by the Helmholtz decomposition what is left is the
   * incompressible part of the flow.
   */
  project(iterations) {
    const { w, h, u, v, pressure: p, divergence: div } = this;
    for (let j = 1; j <= h; j++) {
      for (let i = 1; i <= w; i++) {
        const k = this.at(i, j);
        div[k] = -0.5 * ((u[k + 1] - u[k - 1]) / w + (v[this.at(i, j + 1)] - v[this.at(i, j - 1)]) / h);
        p[k] = 0;
      }
    }
    this.boundary(0, div);
    this.boundary(0, p);
    this.relax(0, p, div, 1, 4, iterations);
    for (let j = 1; j <= h; j++) {
      for (let i = 1; i <= w; i++) {
        const k = this.at(i, j);
        u[k] -= 0.5 * w * (p[k + 1] - p[k - 1]);
        v[k] -= 0.5 * h * (p[this.at(i, j + 1)] - p[this.at(i, j - 1)]);
      }
    }
    this.boundary(1, u);
    this.boundary(2, v);
  }

  /** One time step of `dt` seconds. */
  step(dt, viscosity, fade, iterations) {
    // Velocity: diffuse, project, advect by itself, project.
    [this.u0, this.u] = [this.u, this.u0];
    [this.v0, this.v] = [this.v, this.v0];
    this.diffuse(1, this.u, this.u0, viscosity, dt, iterations);
    this.diffuse(2, this.v, this.v0, viscosity, dt, iterations);
    this.project(iterations);
    [this.u0, this.u] = [this.u, this.u0];
    [this.v0, this.v] = [this.v, this.v0];
    this.advect(1, this.u, this.u0, this.u0, this.v0, dt);
    this.advect(2, this.v, this.v0, this.u0, this.v0, dt);
    this.project(iterations);
    // Dye: carried by the flow, fading slowly.
    for (let c = 0; c < 3; c++) {
      const d = this.dye[c];
      this.dye0.set(d);
      this.advect(0, d, this.dye0, this.u, this.v, dt);
      for (let k = 0; k < d.length; k++) d[k] *= fade;
    }
  }
}
