// Height-field ripples: a web sketch (see docs/web-runtime.md).
//
// The simulation (waves.js) runs on a grid a few device pixels per cell.
// Each frame it steps, then every cell is shaded: the slope bends the view
// of a tiled pool floor (refraction), curvature focuses light into bright
// caustic lines, the water colour tints it, and a highlight appears where
// the surface faces the light. The small image is scaled up to the canvas
// with smoothing.

import { HeightField } from "./waves.js";

/** Device pixels per simulation cell. */
const CELL = 3;
const LIGHT = normalize([-0.4, -0.6, 1.0]);

let field;
let small;
let smallCtx;
let image;
let rainClock = 0;
let last = null;

function normalize([x, y, z]) {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
}

function hexToRgb(hex) {
  const n = Number.parseInt(String(hex).slice(1), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function allocate(lab) {
  const w = Math.max(8, Math.ceil(lab.width / CELL));
  const h = Math.max(8, Math.ceil(lab.height / CELL));
  field = new HeightField(w, h);
  small = new OffscreenCanvas(w, h);
  smallCtx = small.getContext("2d");
  image = smallCtx.createImageData(w, h);
}

export function setup(lab) {
  allocate(lab);
  console.log(`ripples: ${field.width}×${field.height} cells`);
}

export function resize(lab) {
  allocate(lab);
}

export function pointer(event, lab) {
  const x = event.x / CELL;
  const y = event.y / CELL;
  const size = lab.params.dropSize;
  if (event.kind === "down") {
    field.drop(x, y, size, 2.5);
    last = [x, y];
  } else if (event.kind === "move" && lab.pointer.down && last) {
    // Stir along the drag, a bump per cell travelled.
    const steps = Math.ceil(Math.hypot(x - last[0], y - last[1]));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      field.drop(last[0] + (x - last[0]) * t, last[1] + (y - last[1]) * t, size * 0.6, 0.35);
    }
    last = [x, y];
  } else if (event.kind === "up" || event.kind === "leave") {
    last = null;
  }
}

function rain(lab) {
  if (!lab.params.rain) return;
  rainClock += lab.delta;
  // About eight drops a second, of varied size.
  while (rainClock > 0.125) {
    rainClock -= 0.125 * (0.5 + Math.random());
    const r = lab.params.dropSize * (0.4 + Math.random() * 0.6);
    field.drop(Math.random() * field.width, Math.random() * field.height, r, 0.8 + Math.random());
  }
}

function shade(water) {
  const { width: w, height: h, current } = field;
  const data = image.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const left = current[x > 0 ? i - 1 : i];
      const right = current[x < w - 1 ? i + 1 : i];
      const up = current[y > 0 ? i - w : i];
      const down = current[y < h - 1 ? i + w : i];
      const sx = right - left;
      const sy = down - up;
      // Curvature: where the surface is a dip (positive Laplacian) it acts
      // as a lens and focuses light onto the floor. Measured two cells out:
      // the grid's checkerboard mode (period 2) cancels there, as it does in
      // the central-difference slopes above.
      const at = (dx, dy) => current[Math.min(h - 1, Math.max(0, y + dy)) * w + Math.min(w - 1, Math.max(0, x + dx))];
      const curvature = at(-2, 0) + at(2, 0) + at(0, -2) + at(0, 2) - 4 * current[i];
      const caustic = Math.max(-0.3, Math.min(0.8, curvature * 1.2));

      // The floor seen through the surface, shifted by its slope.
      const fx = x + sx * 14;
      const fy = y + sy * 14;
      const gx = ((fx % 24) + 24) % 24;
      const gy = ((fy % 24) + 24) % 24;
      const grout = gx < 1.2 || gy < 1.2;
      const tile = 0.86 + 0.04 * Math.sin(Math.floor(fx / 24) * 12.9898 + Math.floor(fy / 24) * 78.233);
      const floor = (grout ? 0.5 : tile) * (1 + caustic);

      // Light: diffuse from the slope's normal, plus a sharp highlight.
      const n = normalize([-sx * 2.5, -sy * 2.5, 1]);
      const diffuse = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
      const highlight = diffuse ** 60 * 0.9;

      const o = i * 4;
      for (let c = 0; c < 3; c++) {
        const tinted = floor * (0.35 * 255 + 0.65 * water[c]) * (0.55 + 0.45 * diffuse);
        data[o + c] = Math.min(255, tinted + highlight * 255);
      }
      data[o + 3] = 255;
    }
  }
}

export function draw(lab) {
  rain(lab);
  for (let s = 0; s < lab.params.steps; s++) field.step(lab.params.damping);
  shade(hexToRgb(lab.params.water));
  smallCtx.putImageData(image, 0, 0);
  lab.ctx.imageSmoothingEnabled = true;
  lab.ctx.imageSmoothingQuality = "high";
  lab.ctx.drawImage(small, 0, 0, lab.width, lab.height);
}
