// Smoothed particle hydrodynamics with double density relaxation
// (Clavet, Beaudoin and Poulin, "Particle-based Viscoelastic Fluid
// Simulation", 2005), in two dimensions.
//
// Every particle has a position and a velocity. Each step:
//   1. gravity accelerates every particle;
//   2. viscosity: approaching neighbours exchange some of their relative
//      velocity, so the fluid moves together (pairwise impulses);
//   3. predict positions with the velocities;
//   4. double density relaxation: each particle measures its density
//      (how crowded its neighbourhood is, within the radius h) and a
//      "near density" with a sharper kernel, turns them into pressures,
//      and pushes its neighbours apart (or pulls them in) by moving
//      positions directly. The near term keeps particles from clumping and
//      gives the surface its tension;
//   5. walls push particles back inside;
//   6. velocities are what the positions actually did: (x − x_prev) / dt.
// Moving positions rather than integrating forces (position-based
// dynamics) is what makes it stable at a large time step.
// Neighbours are found with a uniform grid of cells of size h.

export interface FluidParams {
  stiffness: number;
  nearStiffness: number;
  restDensity: number;
  viscosity: number;
  gravityX: number;
  gravityY: number;
}

export class Particles {
  readonly h: number;
  width: number;
  height: number;
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  private px: Float32Array;
  private py: Float32Array;
  /** Particle indices sorted by grid cell, and where each cell starts. */
  private order: Int32Array;
  private cellStart: Int32Array;
  private cols = 0;
  private rows = 0;

  constructor(count: number, width: number, height: number, h: number) {
    this.h = h;
    this.width = width;
    this.height = height;
    this.x = new Float32Array(count);
    this.y = new Float32Array(count);
    this.vx = new Float32Array(count);
    this.vy = new Float32Array(count);
    this.px = new Float32Array(count);
    this.py = new Float32Array(count);
    this.order = new Int32Array(count);
    this.cellStart = new Int32Array(1);
    // A block of liquid in the left part of the box, a little apart.
    const spacing = h * 0.45;
    const perRow = Math.max(1, Math.floor((width * 0.45) / spacing));
    for (let i = 0; i < count; i++) {
      this.x[i] = h + (i % perRow) * spacing + Math.random() * 0.1;
      this.y[i] = height - h - Math.floor(i / perRow) * spacing;
    }
  }

  get count(): number {
    return this.x.length;
  }

  /** Sorts particles into grid cells (a counting sort). */
  private buildGrid(): void {
    const { h, count } = this;
    this.cols = Math.max(1, Math.ceil(this.width / h));
    this.rows = Math.max(1, Math.ceil(this.height / h));
    const cells = this.cols * this.rows;
    if (this.cellStart.length !== cells + 1) this.cellStart = new Int32Array(cells + 1);
    const start = this.cellStart;
    start.fill(0);
    const cellOf = new Int32Array(count);
    for (let i = 0; i < count; i++) {
      const cx = Math.min(this.cols - 1, Math.max(0, Math.floor((this.x[i] ?? 0) / h)));
      const cy = Math.min(this.rows - 1, Math.max(0, Math.floor((this.y[i] ?? 0) / h)));
      const c = cy * this.cols + cx;
      cellOf[i] = c;
      start[c + 1] = (start[c + 1] ?? 0) + 1;
    }
    for (let c = 0; c < cells; c++) start[c + 1] = (start[c + 1] ?? 0) + (start[c] ?? 0);
    const fill = start.slice(0, cells);
    for (let i = 0; i < count; i++) {
      const c = cellOf[i] ?? 0;
      this.order[fill[c] ?? 0] = i;
      fill[c] = (fill[c] ?? 0) + 1;
    }
  }

  /** Calls `visit(j)` for every particle j in the 3×3 cells around (x, y). */
  private neighbours(x: number, y: number, visit: (j: number) => void): void {
    const cx = Math.floor(x / this.h);
    const cy = Math.floor(y / this.h);
    for (let gy = Math.max(0, cy - 1); gy <= Math.min(this.rows - 1, cy + 1); gy++) {
      for (let gx = Math.max(0, cx - 1); gx <= Math.min(this.cols - 1, cx + 1); gx++) {
        const c = gy * this.cols + gx;
        for (let k = this.cellStart[c] ?? 0; k < (this.cellStart[c + 1] ?? 0); k++) visit(this.order[k] ?? 0);
      }
    }
  }

  /** One step of `dt` (in frames). */
  step(p: FluidParams, dt: number, stir: { x: number; y: number; dx: number; dy: number } | null): void {
    const { h, count, x, y, vx, vy, px, py } = this;
    for (let i = 0; i < count; i++) {
      vx[i] = (vx[i] ?? 0) + p.gravityX * dt;
      vy[i] = (vy[i] ?? 0) + p.gravityY * dt;
      // Stirring: particles near the pointer take on its motion.
      if (stir) {
        const dx = (x[i] ?? 0) - stir.x;
        const dy = (y[i] ?? 0) - stir.y;
        const fall = Math.exp(-(dx * dx + dy * dy) / (h * h * 4));
        vx[i] = (vx[i] ?? 0) + (stir.dx - (vx[i] ?? 0)) * fall * 0.5;
        vy[i] = (vy[i] ?? 0) + (stir.dy - (vy[i] ?? 0)) * fall * 0.5;
      }
    }
    // Viscosity: impulses between approaching neighbours.
    this.buildGrid();
    if (p.viscosity > 0) {
      for (let i = 0; i < count; i++) {
        const xi = x[i] ?? 0;
        const yi = y[i] ?? 0;
        this.neighbours(xi, yi, (j) => {
          if (j <= i) return;
          const dx = (x[j] ?? 0) - xi;
          const dy = (y[j] ?? 0) - yi;
          const r = Math.hypot(dx, dy);
          const q = r / h;
          if (q >= 1 || r < 1e-6) return;
          const nx = dx / r;
          const ny = dy / r;
          // Inward radial velocity.
          const u = ((vx[i] ?? 0) - (vx[j] ?? 0)) * nx + ((vy[i] ?? 0) - (vy[j] ?? 0)) * ny;
          if (u <= 0) return;
          const impulse = dt * (1 - q) * p.viscosity * u * 0.5;
          vx[i] = (vx[i] ?? 0) - impulse * nx;
          vy[i] = (vy[i] ?? 0) - impulse * ny;
          vx[j] = (vx[j] ?? 0) + impulse * nx;
          vy[j] = (vy[j] ?? 0) + impulse * ny;
        });
      }
    }
    // Predict positions.
    for (let i = 0; i < count; i++) {
      px[i] = x[i] ?? 0;
      py[i] = y[i] ?? 0;
      x[i] = (x[i] ?? 0) + (vx[i] ?? 0) * dt;
      y[i] = (y[i] ?? 0) + (vy[i] ?? 0) * dt;
    }
    // Double density relaxation.
    this.buildGrid();
    for (let i = 0; i < count; i++) {
      const xi = x[i] ?? 0;
      const yi = y[i] ?? 0;
      let density = 0;
      let near = 0;
      this.neighbours(xi, yi, (j) => {
        if (j === i) return;
        const q = Math.hypot((x[j] ?? 0) - xi, (y[j] ?? 0) - yi) / h;
        if (q < 1) {
          const a = 1 - q;
          density += a * a;
          near += a * a * a;
        }
      });
      const pressure = p.stiffness * (density - p.restDensity);
      const nearPressure = p.nearStiffness * near;
      let dxi = 0;
      let dyi = 0;
      this.neighbours(xi, yi, (j) => {
        if (j === i) return;
        const dx = (x[j] ?? 0) - xi;
        const dy = (y[j] ?? 0) - yi;
        const r = Math.hypot(dx, dy);
        const q = r / h;
        if (q >= 1 || r < 1e-6) return;
        const a = 1 - q;
        const d = dt * dt * (pressure * a + nearPressure * a * a) * h;
        const ox = (dx / r) * d * 0.5;
        const oy = (dy / r) * d * 0.5;
        x[j] = (x[j] ?? 0) + ox;
        y[j] = (y[j] ?? 0) + oy;
        dxi -= ox;
        dyi -= oy;
      });
      x[i] = xi + dxi;
      y[i] = yi + dyi;
    }
    // Walls, then velocities from the actual motion.
    const margin = h * 0.25;
    for (let i = 0; i < count; i++) {
      x[i] = Math.min(Math.max(x[i] ?? 0, margin), this.width - margin);
      y[i] = Math.min(Math.max(y[i] ?? 0, margin), this.height - margin);
      vx[i] = ((x[i] ?? 0) - (px[i] ?? 0)) / dt;
      vy[i] = ((y[i] ?? 0) - (py[i] ?? 0)) / dt;
    }
  }
}
