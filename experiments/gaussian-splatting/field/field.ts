// A neural radiance field: a function that says, for every place, how dense it
// is there, and, for every direction, what colour it sends that way. There is
// no surface anywhere. A picture is made by walking along each pixel's ray and
// adding up what is met (Mildenhall and others, 2020).
//
// The first ones were one large network, and took a day. This is one of their
// quick descendants (as Sun, Sun and Chen's direct voxel grids, 2022): density and a
// handful of features lie in a grid, and a network of one small layer turns
// features and direction into a colour. All gradients are worked out by hand.

import { gaussian, random } from "../shared/kit.ts";
import { BACKGROUND, type Camera, type Photo, through, type V3 } from "../shared/scene.ts";

/** The box the field fills. */
export const LOW: V3 = [-1.32, -0.2, -1.32];
export const HIGH: V3 = [1.32, 1.66, 1.32];
/** Features at every place of the grid, besides density. */
export const FEATURES = 7;
export const CHANNELS = FEATURES + 1;
/** What goes into the network: features, the direction, and its products (which let a gleam be sharp). */
export const INPUTS = FEATURES + 9;
export const HIDDEN = 24;
const THIN = 6e-4; // a sample that counts less than this is not asked for its colour

export function facing(d: ArrayLike<number>, out: Float32Array | Float64Array, at: number): void {
  const [x, y, z] = [d[0]!, d[1]!, d[2]!];
  out[at] = x;
  out[at + 1] = y;
  out[at + 2] = z;
  out[at + 3] = 2 * x * y;
  out[at + 4] = 2 * y * z;
  out[at + 5] = 2 * z * x;
  out[at + 6] = x * x - z * z;
  out[at + 7] = 1.5 * y * y - 0.5;
  out[at + 8] = 4 * y * y * y - 3 * y;
}
class Adam {
  m: Float32Array<ArrayBuffer>;
  v: Float32Array<ArrayBuffer>;
  constructor(n: number) {
    this.m = new Float32Array(n);
    this.v = new Float32Array(n);
  }
  step(p: Float32Array, g: Float32Array, from: number, to: number, rate: number): void {
    const { m, v } = this;
    for (let i = from; i < to; i++) {
      const d = g[i]!;
      m[i] = 0.9 * m[i]! + 0.1 * d;
      v[i] = 0.99 * v[i]! + 0.01 * d * d;
      p[i]! -= (rate * m[i]!) / (Math.sqrt(v[i]!) + 1e-9);
      g[i] = 0;
    }
  }
}
export class Field {
  /** Places of the grid along each side, and how far apart. */
  nx = 0;
  ny = 0;
  nz = 0;
  cell = 0;
  /** CHANNELS numbers at each place: density before softening, then the features. */
  grid: Float32Array<ArrayBuffer> = new Float32Array(0);
  /** The network: inputs to hidden (by hidden), hidden's offsets, hidden to colour (by colour), offsets. */
  readonly net: Float32Array<ArrayBuffer>;
  static readonly B1 = INPUTS * HIDDEN;
  static readonly W2 = INPUTS * HIDDEN + HIDDEN;
  static readonly B2 = INPUTS * HIDDEN + HIDDEN + 3 * HIDDEN;
  steps = 0;
  /** What density costs by itself. Without it the empty box fills with haze that no photograph contradicts. */
  thrift = 0.0005;
  /** Density where the grid holds 0: so little that a ray crosses the empty box almost unhindered. */
  shift = 0;
  private gGrid: Float32Array<ArrayBuffer> = new Float32Array(0);
  private readonly gNet: Float32Array<ArrayBuffer>;
  private aGrid = new Adam(0);
  private readonly aNet: Adam;
  private touched: Uint32Array<ArrayBuffer> = new Uint32Array(0);
  private marked: Uint8Array<ArrayBuffer> = new Uint8Array(0);
  private touches = 0;
  /** Cells where there is something, or something is near. The rest is stepped over. */
  private full: Uint8Array<ArrayBuffer> = new Uint8Array(0);
  private readonly rand: () => number;

  constructor(across: number, seed: number) {
    this.rand = random(seed);
    const n = Field.B2 + 3;
    this.net = new Float32Array(n);
    for (let i = 0; i < Field.B1; i++) this.net[i] = gaussian(this.rand) * Math.sqrt(1.4 / INPUTS);
    for (let i = Field.W2; i < Field.B2; i++) this.net[i] = gaussian(this.rand) * Math.sqrt(1 / HIDDEN) * 0.5;
    this.gNet = new Float32Array(n);
    this.aNet = new Adam(n);
    this.resize(across);
  }
  /** Makes the grid finer or coarser, keeping what it says. */
  resize(across: number): void {
    const old = { grid: this.grid, nx: this.nx, ny: this.ny, nz: this.nz, cell: this.cell };
    this.cell = (HIGH[0] - LOW[0]) / (across - 1);
    this.nx = across;
    this.ny = Math.round((HIGH[1] - LOW[1]) / this.cell) + 1;
    this.nz = across;
    const n = this.nx * this.ny * this.nz;
    const grid = new Float32Array(n * CHANNELS);
    if (old.grid.length === 0) for (let i = 0; i < grid.length; i++) grid[i] = i % CHANNELS === 0 ? 0 : 0.1 * gaussian(this.rand);
    else {
      const out = new Float64Array(CHANNELS);
      for (let z = 0; z < this.nz; z++) for (let y = 0; y < this.ny; y++) for (let x = 0; x < this.nx; x++) {
        const s = this.cell / old.cell;
        blend(old.grid, old.nx, old.ny, old.nz, x * s, y * s, z * s, out);
        grid.set(out, ((z * this.ny + y) * this.nx + x) * CHANNELS);
      }
    }
    this.grid = grid;
    this.gGrid = new Float32Array(grid.length);
    this.aGrid = new Adam(grid.length);
    this.touched = new Uint32Array(n);
    this.marked = new Uint8Array(n);
    this.touches = 0;
    this.full = new Uint8Array(n).fill(1);
    if (old.grid.length > 0) this.clearOut();
    // A cell of untouched grid stops a hundredth of the light.
    if (old.grid.length === 0) this.shift = Math.log(Math.exp(0.01 / this.cell) - 1);
  }
  /** Marks what is empty, with a cell's margin round everything that is not, so that things may still grow. */
  clearOut(): void {
    const { nx, ny, nz, grid } = this;
    const n = nx * ny * nz;
    // Something: a cell that stops more than a fiftieth of the light.
    const least = Math.log(Math.exp(0.02 / this.cell) - 1) - this.shift;
    let a = new Uint8Array(n);
    for (let i = 0; i < n; i++) a[i] = grid[i * CHANNELS]! > least ? 1 : 0;
    // Spread by two places along each side in turn: a sample asks the corner below it, and needs the margin both ways.
    for (const [step, size] of [[1, nx], [nx, ny], [nx * ny, nz]] as const) {
      const b = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        if (a[i] === 0) continue;
        const at = Math.floor(i / step) % size;
        for (let q = -2; q <= 1; q++) if (at + q >= 0 && at + q < size) b[i + q * step] = 1;
      }
      a = b;
    }
    this.full = a;
  }
  /** Share of the box that is not empty. */
  get filled(): number {
    let s = 0;
    for (const v of this.full) s += v;
    return s / this.full.length;
  }
  get numbers(): number {
    return this.grid.length + this.net.length;
  }

  // ------------------------------------------------------------ one ray

  /** Work space for a ray: each sample's place in the grid, its weights, and what came out. */
  private readonly s = {
    max: 512,
    base: new Int32Array(512),
    frac: new Float32Array(512 * 3),
    raw: new Float32Array(512),
    a: new Float32Array(512),
    t: new Float32Array(512),
    colour: new Float32Array(512 * 3),
    input: new Float32Array(512 * INPUTS),
    hidden: new Float32Array(512 * HIDDEN),
    asked: new Uint8Array(512),
  };
  private count = 0;
  private stepLength = 0;
  private rest = 1;
  private readonly side = new Float32Array(9);

  /** Walks a ray through the box and adds up what it meets. `offset` (0 to 1): where in the first step to begin. */
  ray(o: ArrayLike<number>, d: ArrayLike<number>, oi: number, di: number, offset: number, out: Float32Array | Float64Array): void {
    const { s, grid, net, nx, ny, cell } = this;
    let near = 0;
    let far = 1e9;
    for (let q = 0; q < 3; q++) {
      const inv = 1 / (d[di + q]! || 1e-9);
      const a = (LOW[q]! - o[oi + q]!) * inv;
      const b = (HIGH[q]! - o[oi + q]!) * inv;
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
    }
    const h = (this.stepLength = cell * 0.9);
    this.count = far > near ? Math.min(s.max, Math.floor((far - near) / h)) : 0;
    this.side.fill(0);
    facing([d[di]!, d[di + 1]!, d[di + 2]!], this.side, 0);
    let [r, g, b] = [0, 0, 0];
    let t = 1;
    const area = nx * ny;
    // What the direction adds to each hidden number is the same all along the ray.
    const lean = this.lean;
    for (let j = 0; j < HIDDEN; j++) {
      let v = net[Field.B1 + j]!;
      for (let q = 0; q < 9; q++) v += net[j * INPUTS + FEATURES + q]! * this.side[q]!;
      lean[j] = v;
    }
    const inputs = s.input;
    for (let i = 0; i < this.count; i++) {
      const at = near + (i + offset) * h;
      const x = Math.min(Math.max((o[oi]! + d[di]! * at - LOW[0]) / cell, 0), nx - 1.001);
      const y = Math.min(Math.max((o[oi + 1]! + d[di + 1]! * at - LOW[1]) / cell, 0), ny - 1.001);
      const z = Math.min(Math.max((o[oi + 2]! + d[di + 2]! * at - LOW[2]) / cell, 0), this.nz - 1.001);
      const ix = x | 0;
      const iy = y | 0;
      const iz = z | 0;
      const fx = x - ix;
      const fy = y - iy;
      const fz = z - iz;
      const place = iz * area + iy * nx + ix;
      if (this.full[place] === 0) {
        s.base[i] = -1;
        s.a[i] = 0;
        continue;
      }
      const k = place * CHANNELS;
      s.base[i] = k;
      s.frac[3 * i] = fx;
      s.frac[3 * i + 1] = fy;
      s.frac[3 * i + 2] = fz;
      const dx = CHANNELS;
      const dy = nx * CHANNELS;
      const dz = area * CHANNELS;
      const raw = ((grid[k]! * (1 - fx) + grid[k + dx]! * fx) * (1 - fy) + (grid[k + dy]! * (1 - fx) + grid[k + dy + dx]! * fx) * fy) * (1 - fz) + ((grid[k + dz]! * (1 - fx) + grid[k + dz + dx]! * fx) * (1 - fy) + (grid[k + dz + dy]! * (1 - fx) + grid[k + dz + dy + dx]! * fx) * fy) * fz + this.shift;
      s.raw[i] = raw;
      const dense = raw > 20 ? raw : Math.log(1 + Math.exp(raw));
      const a = 1 - Math.exp(-dense * h);
      s.a[i] = a;
      s.t[i] = t;
      const w = t * a;
      s.asked[i] = 0;
      if (w > THIN) {
        s.asked[i] = 1;
        // Features here, eight corners each.
        const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
        const n0 = i * INPUTS;
        for (let q = 0; q < FEATURES; q++) {
          const c = k + 1 + q;
          inputs[n0 + q] = (grid[c]! * w00 + grid[c + dx]! * w10 + grid[c + dy]! * w01 + grid[c + dy + dx]! * w11) * (1 - fz) + (grid[c + dz]! * w00 + grid[c + dz + dx]! * w10 + grid[c + dz + dy]! * w01 + grid[c + dz + dy + dx]! * w11) * fz;
        }
        let [c0, c1, c2] = [net[Field.B2]!, net[Field.B2 + 1]!, net[Field.B2 + 2]!];
        for (let j = 0; j < HIDDEN; j++) {
          let v = lean[j]!;
          const row = j * INPUTS;
          for (let q = 0; q < FEATURES; q++) v += net[row + q]! * inputs[n0 + q]!;
          v = v > 0 ? v : 0.02 * v;
          s.hidden[i * HIDDEN + j] = v;
          c0 += net[Field.W2 + j]! * v;
          c1 += net[Field.W2 + HIDDEN + j]! * v;
          c2 += net[Field.W2 + 2 * HIDDEN + j]! * v;
        }
        c0 = 1 / (1 + Math.exp(-c0));
        c1 = 1 / (1 + Math.exp(-c1));
        c2 = 1 / (1 + Math.exp(-c2));
        s.colour[3 * i] = c0;
        s.colour[3 * i + 1] = c1;
        s.colour[3 * i + 2] = c2;
        r += w * c0;
        g += w * c1;
        b += w * c2;
      }
      t *= 1 - a;
      if (t < 1e-3) {
        this.count = i + 1;
        break;
      }
    }
    this.rest = t;
    out[0] = r + t * BACKGROUND[0];
    out[1] = g + t * BACKGROUND[1];
    out[2] = b + t * BACKGROUND[2];
  }
  /** The last ray backwards: given how the error grows with its colour, how it grows with every number that made it. */
  private back(w0: number, w1: number, w2: number, thrift = 0): void {
    const { s, net, gNet, gGrid, nx, ny } = this;
    const h = this.stepLength;
    const area = nx * ny;
    const corner = this.corner;
    const share = this.share;
    const sum = this.sum;
    sum.fill(0);
    let behind = this.rest * (w0 * BACKGROUND[0] + w1 * BACKGROUND[1] + w2 * BACKGROUND[2]);
    for (let i = this.count - 1; i >= 0; i--) {
      const k = s.base[i]!;
      if (k < 0) continue;
      const a = s.a[i]!;
      const t = s.t[i]!;
      const w = t * a;
      const fx = s.frac[3 * i]!;
      const fy = s.frac[3 * i + 1]!;
      const fz = s.frac[3 * i + 2]!;
      for (let c = 0; c < 8; c++) {
        corner[c] = k + ((c & 1) + ((c >> 1) & 1) * nx + (c >> 2) * area) * CHANNELS;
        share[c] = ((c & 1) === 1 ? fx : 1 - fx) * ((c & 2) === 2 ? fy : 1 - fy) * ((c & 4) === 4 ? fz : 1 - fz);
      }
      let own = 0;
      if (s.asked[i] === 1) {
        const c0 = s.colour[3 * i]!;
        const c1 = s.colour[3 * i + 1]!;
        const c2 = s.colour[3 * i + 2]!;
        own = w0 * c0 + w1 * c1 + w2 * c2;
        // Through the network.
        const e0 = w * w0 * c0 * (1 - c0);
        const e1 = w * w1 * c1 * (1 - c1);
        const e2 = w * w2 * c2 * (1 - c2);
        gNet[Field.B2]! += e0;
        gNet[Field.B2 + 1]! += e1;
        gNet[Field.B2 + 2]! += e2;
        const n0 = i * INPUTS;
        const into = this.into;
        into.fill(0);
        for (let j = 0; j < HIDDEN; j++) {
          const v = s.hidden[i * HIDDEN + j]!;
          gNet[Field.W2 + j]! += e0 * v;
          gNet[Field.W2 + HIDDEN + j]! += e1 * v;
          gNet[Field.W2 + 2 * HIDDEN + j]! += e2 * v;
          const e = (e0 * net[Field.W2 + j]! + e1 * net[Field.W2 + HIDDEN + j]! + e2 * net[Field.W2 + 2 * HIDDEN + j]!) * (v > 0 ? 1 : 0.02);
          sum[j]! += e;
          const row = j * INPUTS;
          for (let q = 0; q < FEATURES; q++) {
            gNet[row + q]! += e * s.input[n0 + q]!;
            into[q]! += e * net[row + q]!;
          }
        }
        for (let c = 0; c < 8; c++) for (let q = 0; q < FEATURES; q++) gGrid[corner[c]! + 1 + q]! += share[c]! * into[q]!;
      }
      const da = t * own - behind / Math.max(1 - a, 1e-6);
      behind += w * own;
      const dense = ((da * (1 - a) + thrift) * h) / (1 + Math.exp(-s.raw[i]!));
      for (let c = 0; c < 8; c++) {
        const at = corner[c]!;
        gGrid[at]! += share[c]! * dense;
        const place = at / CHANNELS;
        if (this.marked[place] === 0) {
          this.marked[place] = 1;
          this.touched[this.touches++] = place;
        }
      }
    }
    for (let j = 0; j < HIDDEN; j++) {
      gNet[Field.B1 + j]! += sum[j]!;
      for (let q = 0; q < 9; q++) gNet[j * INPUTS + FEATURES + q]! += sum[j]! * this.side[q]!;
    }
  }
  private readonly into = new Float32Array(FEATURES);
  private readonly lean = new Float32Array(HIDDEN);
  private readonly sum = new Float32Array(HIDDEN);
  private readonly corner = new Int32Array(8);
  private readonly share = new Float32Array(8);

  private taken = 0;
  private error = 0;
  /**
   * One step of learning, from so many pixels picked by chance out of all
   * photographs. Returns the mean squared error; or, if time ran out before all
   * pixels were done, NaN: call again to go on with the same step.
   */
  learn(rays: Rays, batch: number, until = Infinity, pace = 1): number {
    const { rand } = this;
    const out = new Float64Array(3);
    for (; this.taken < batch; this.taken++) {
      if (this.taken % 16 === 0 && until < Infinity && performance.now() > until) return NaN;
      const i = Math.floor(rand() * rays.count);
      this.ray(rays.from, rays.way, 3 * Math.floor(i / rays.each), 3 * i, rand(), out);
      const [d0, d1, d2] = [out[0]! - rays.rgb[3 * i]!, out[1]! - rays.rgb[3 * i + 1]!, out[2]! - rays.rgb[3 * i + 2]!];
      this.error += d0 * d0 + d1 * d1 + d2 * d2;
      this.back((2 * d0) / batch, (2 * d1) / batch, (2 * d2) / batch, this.thrift / batch);
    }
    this.apply(pace);
    const loss = this.error / batch / 3;
    this.taken = 0;
    this.error = 0;
    return loss;
  }
  private apply(pace: number): void {
    this.steps++;
    const fade = pace * Math.max(0.12, Math.exp(-this.steps / 1400));
    for (let i = 0; i < this.touches; i++) {
      const p = this.touched[i]!;
      this.marked[p] = 0;
      this.aGrid.step(this.grid, this.gGrid, p * CHANNELS, p * CHANNELS + 1, 0.22 * fade);
      this.aGrid.step(this.grid, this.gGrid, p * CHANNELS + 1, (p + 1) * CHANNELS, 0.06 * fade);
    }
    this.touches = 0;
    this.aNet.step(this.net, this.gNet, 0, this.net.length, 0.004 * fade);
  }
  /** The gradient for one pixel, for the tests: that of the grid and that of the network, copied and cleared. */
  gradient(o: V3, d: V3, want: V3): { loss: number; grid: Float32Array; net: Float32Array } {
    const out = new Float64Array(3);
    this.ray(o, d, 0, 0, 0.5, out);
    const e = [out[0]! - want[0], out[1]! - want[1], out[2]! - want[2]];
    this.back(2 * e[0]!, 2 * e[1]!, 2 * e[2]!);
    const r = { loss: e[0]! ** 2 + e[1]! ** 2 + e[2]! ** 2, grid: this.gGrid.slice(), net: this.gNet.slice() };
    this.gGrid.fill(0);
    this.gNet.fill(0);
    this.marked.fill(0);
    this.touches = 0;
    return r;
  }
  /** A whole picture, slowly (the sketch draws with the graphics card). */
  render(c: Camera, rgb: Float32Array): void {
    const out = new Float64Array(3);
    for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) {
      this.ray(c.at, through(c, x, y), 0, 0, 0.5, out);
      rgb.set(out, 3 * (y * c.w + x));
    }
  }
}
/** All channels at a place between grid points. */
function blend(grid: Float32Array, nx: number, ny: number, nz: number, x: number, y: number, z: number, out: Float64Array): void {
  x = Math.min(Math.max(x, 0), nx - 1.001);
  y = Math.min(Math.max(y, 0), ny - 1.001);
  z = Math.min(Math.max(z, 0), nz - 1.001);
  const [ix, iy, iz] = [x | 0, y | 0, z | 0];
  const [fx, fy, fz] = [x - ix, y - iy, z - iz];
  out.fill(0);
  for (let c = 0; c < 8; c++) {
    const w = (c & 1 ? fx : 1 - fx) * (c & 2 ? fy : 1 - fy) * (c & 4 ? fz : 1 - fz);
    const k = (((iz + (c >> 2)) * ny + iy + ((c >> 1) & 1)) * nx + ix + (c & 1)) * CHANNELS;
    for (let q = 0; q < CHANNELS; q++) out[q]! += w * grid[k + q]!;
  }
}
/** Every pixel of every photograph as a ray and the colour it should have. */
export interface Rays {
  from: Float32Array;
  way: Float32Array;
  rgb: Float32Array;
  count: number;
  /** Pixels in one photograph. */
  each: number;
}
export function raysOf(photos: Photo[]): Rays {
  const each = photos[0]!.camera.w * photos[0]!.camera.h;
  const count = each * photos.length;
  const r: Rays = { from: new Float32Array(3 * photos.length), way: new Float32Array(3 * count), rgb: new Float32Array(3 * count), count, each };
  photos.forEach((p, k) => {
    r.from.set(p.camera.at, 3 * k);
    r.rgb.set(p.rgb, 3 * k * each);
    for (let i = 0; i < each; i++) r.way.set(through(p.camera, i % p.camera.w, Math.floor(i / p.camera.w)), 3 * (k * each + i));
  });
  return r;
}
