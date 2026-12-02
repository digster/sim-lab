/// <reference path="../../../sdk/web/simlab.d.ts" />
// Physarum transport networks: a TypeScript web sketch (see
// docs/web-runtime.md). The model is in swarm.ts; this file sizes it to the
// pane, feeds the pointer in, and draws the trail.
//
// The simulation runs on a grid of one cell per CELL device pixels; the
// trail is mapped to colour and scaled up to the canvas with smoothing.

import { type Start, Swarm, type SwarmParams } from "./swarm.ts";

const CELL = 2;
const DEGREES = Math.PI / 180;

let swarm: Swarm;
let small: OffscreenCanvas;
let smallCtx: OffscreenCanvasRenderingContext2D;
let image: ImageData;
/** What the current swarm was built with, to rebuild when it changes. */
let built = "";

function settings(lab: Lab): SwarmParams {
  return {
    sensorAngle: Number(lab.params.sensorAngle) * DEGREES,
    sensorDistance: Number(lab.params.sensorDistance),
    turnAngle: Number(lab.params.turnAngle) * DEGREES,
    decay: Number(lab.params.decay),
  };
}

function build(lab: Lab): void {
  const width = Math.max(16, Math.ceil(lab.width / CELL));
  const height = Math.max(16, Math.ceil(lab.height / CELL));
  const count = Math.round(Number(lab.params.agents) * 1000);
  const start = String(lab.params.start) as Start;
  swarm = new Swarm(width, height, count, start);
  small = new OffscreenCanvas(width, height);
  const ctx = small.getContext("2d");
  if (!ctx) throw new Error("no 2D context for the trail image");
  smallCtx = ctx;
  image = smallCtx.createImageData(width, height);
  built = `${width}x${height}:${count}:${start}`;
  console.log(`physarum: ${count} agents on ${width}×${height} cells`);
}

function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function setup(lab: Lab): void {
  build(lab);
}

export function resize(lab: Lab): void {
  build(lab);
}

export function draw(lab: Lab): void {
  // A different agent count or start rebuilds the swarm.
  const wanted = `${Math.max(16, Math.ceil(lab.width / CELL))}x${Math.max(16, Math.ceil(lab.height / CELL))}:${Math.round(Number(lab.params.agents) * 1000)}:${String(lab.params.start)}`;
  if (wanted !== built) build(lab);

  if (lab.pointer.down && lab.pointer.inside) {
    swarm.feed(lab.pointer.x / CELL, lab.pointer.y / CELL, 6, 40);
  }
  swarm.step(settings(lab));

  // Trail to colour: dark blue-black through the chosen colour to white.
  const [r, g, b] = hexToRgb(String(lab.params.colour));
  const data = image.data;
  const trail = swarm.trail;
  for (let i = 0; i < trail.length; i++) {
    const t = 1 - Math.exp(-(trail[i] ?? 0) * 0.025);
    const hot = Math.max(0, t - 0.85) / 0.15;
    const o = i * 4;
    data[o] = 6 + t * (r - 6) + hot * (255 - r);
    data[o + 1] = 8 + t * (g - 8) + hot * (255 - g);
    data[o + 2] = 18 + t * (b - 18) + hot * (255 - b);
    data[o + 3] = 255;
  }
  smallCtx.putImageData(image, 0, 0);
  lab.ctx.imageSmoothingEnabled = true;
  lab.ctx.imageSmoothingQuality = "high";
  lab.ctx.drawImage(small, 0, 0, lab.width, lab.height);
}
