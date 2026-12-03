/// <reference path="../../../sdk/web/simlab.d.ts" />
// SPH particles: a TypeScript web sketch (see docs/web-runtime.md). The
// solver is in sph.ts; this file fits the box to the pane, turns pointer
// drags into stirring and the arrow keys into a tilted gravity, and draws
// the particles.
//
// Units: lengths in points (CSS pixels, the canvas size over its pixel
// ratio), time in frames; two solver steps per frame.

import { type FluidParams, Particles } from "./sph.ts";

/** Interaction radius h, in points. */
const H = 16;
const STEPS = 2;

let fluid: Particles;
let built = "";
let last: { x: number; y: number } | null = null;
let stir: { x: number; y: number; dx: number; dy: number } | null = null;

function build(lab: Lab): void {
  const width = lab.width / lab.pixelRatio;
  const height = lab.height / lab.pixelRatio;
  fluid = new Particles(Number(lab.params.particles), width, height, H);
  built = `${Number(lab.params.particles)}`;
  console.log(`sph: ${fluid.count} particles in ${Math.round(width)}×${Math.round(height)} points`);
}

export function setup(lab: Lab): void {
  build(lab);
}

export function resize(lab: Lab): void {
  // Keep the particles; just move the walls.
  fluid.width = lab.width / lab.pixelRatio;
  fluid.height = lab.height / lab.pixelRatio;
}

export function pointer(event: LabPointerEvent, lab: Lab): void {
  const x = event.x / lab.pixelRatio;
  const y = event.y / lab.pixelRatio;
  if (event.kind === "down") last = { x, y };
  else if (event.kind === "move" && lab.pointer.down && last) {
    stir = { x, y, dx: (x - last.x) / STEPS, dy: (y - last.y) / STEPS };
    last = { x, y };
  } else if (event.kind === "up" || event.kind === "leave") {
    last = null;
    stir = null;
  }
}

function settings(lab: Lab): FluidParams {
  // Gravity points down; the arrow keys tilt it.
  const g = Number(lab.params.gravity);
  let gx = 0;
  let gy = g;
  if (lab.keys.has("ArrowLeft")) gx -= g;
  if (lab.keys.has("ArrowRight")) gx += g;
  if (lab.keys.has("ArrowUp")) gy = -g;
  return {
    stiffness: Number(lab.params.stiffness),
    nearStiffness: Number(lab.params.nearStiffness),
    restDensity: Number(lab.params.restDensity),
    viscosity: Number(lab.params.viscosity),
    gravityX: gx,
    gravityY: gy,
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function draw(lab: Lab): void {
  if (built !== `${Number(lab.params.particles)}`) build(lab);
  const p = settings(lab);
  for (let s = 0; s < STEPS; s++) fluid.step(p, 1, stir);
  stir = null;

  const ctx = lab.ctx;
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "#06080e";
  ctx.fillRect(0, 0, lab.width, lab.height);
  // Particles as soft discs, added together: crowded liquid glows, single
  // drops stay faint. Faster particles are whiter (foam and spray).
  ctx.globalCompositeOperation = "lighter";
  const [r, g, b] = hexToRgb(String(lab.params.colour));
  const radius = H * 0.55 * lab.pixelRatio;
  for (let i = 0; i < fluid.count; i++) {
    const speed = Math.hypot(fluid.vx[i] ?? 0, fluid.vy[i] ?? 0);
    const white = Math.min(1, speed / 6);
    const cr = Math.round(r + (255 - r) * white);
    const cg = Math.round(g + (255 - g) * white);
    const cb = Math.round(b + (255 - b) * white);
    ctx.fillStyle = `rgba(${cr},${cg},${cb},0.07)`;
    ctx.beginPath();
    ctx.arc((fluid.x[i] ?? 0) * lab.pixelRatio, (fluid.y[i] ?? 0) * lab.pixelRatio, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
}
