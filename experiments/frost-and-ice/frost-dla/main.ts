/// <reference path="../../../sdk/web/simlab.d.ts" />
// Frost: diffusion-limited aggregation on a window pane, drawn (a
// TypeScript web sketch; the model is in dla.ts). One grid cell is CELL
// device pixels. Newly frozen frost is bright white; it turns bluer as more
// frost forms after it, so the growth's history shows. Press on the pane to breathe on it
// and melt the frost there.

import { Frost, type FrostParams } from "./dla.ts";

const CELL = 3;

let frost: Frost;
let small: OffscreenCanvas;
let smallCtx: OffscreenCanvasRenderingContext2D;
let image: ImageData;
let built = "";

function key(lab: Lab): string {
  return `${Math.ceil(lab.width / CELL)}x${Math.ceil(lab.height / CELL)}:${Number(lab.params.walkers)}:${Number(lab.params.seed)}`;
}

function build(lab: Lab): void {
  const width = Math.max(32, Math.ceil(lab.width / CELL));
  const height = Math.max(32, Math.ceil(lab.height / CELL));
  frost = new Frost(width, height, Number(lab.params.walkers), Number(lab.params.seed));
  small = new OffscreenCanvas(width, height);
  const ctx = small.getContext("2d");
  if (!ctx) throw new Error("no 2D context");
  smallCtx = ctx;
  image = smallCtx.createImageData(width, height);
  built = key(lab);
  console.log(`frost: ${frost.walkers.length / 2} walkers on ${width}×${height} cells`);
}

export function setup(lab: Lab): void {
  build(lab);
}

export function resize(lab: Lab): void {
  build(lab);
}

export function draw(lab: Lab): void {
  if (key(lab) !== built) build(lab);
  const params: FrostParams = {
    stickiness: Number(lab.params.stickiness),
    drift: Number(lab.params.drift),
  };
  if (lab.pointer.down && lab.pointer.inside) {
    frost.melt(lab.pointer.x / CELL, lab.pointer.y / CELL, 14);
  }
  frost.step(params, Number(lab.params.speed));

  // A night window: dark blue, a little lighter low down; frost from bright
  // white (fresh) to pale blue (old).
  const { width, height, frozen } = frost;
  const now = frost.count;
  const data = image.data;
  for (let y = 0; y < height; y++) {
    const sky = y / height;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const o = i * 4;
      const t = frozen[i] ?? 0;
      if (t === 0) {
        data[o] = 8 + 10 * sky;
        data[o + 1] = 14 + 16 * sky;
        data[o + 2] = 30 + 26 * sky;
      } else {
        // Age in cells frozen since: the newest 20000 shade from white to blue.
        const age = Math.min(1, (now - t) / 20000);
        data[o] = 250 - 90 * age;
        data[o + 1] = 252 - 60 * age;
        data[o + 2] = 255 - 20 * age;
      }
      data[o + 3] = 255;
    }
  }
  if (lab.params.showWalkers === true) {
    const w = frost.walkers;
    for (let i = 0; i < w.length; i += 2) {
      const o = ((w[i + 1] ?? 0) * width + (w[i] ?? 0)) * 4;
      data[o] = 255;
      data[o + 1] = 170;
      data[o + 2] = 60;
    }
  }
  smallCtx.putImageData(image, 0, 0);
  lab.ctx.imageSmoothingEnabled = false;
  lab.ctx.drawImage(small, 0, 0, lab.width, lab.height);
}
