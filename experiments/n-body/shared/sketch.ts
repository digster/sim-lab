/// <reference path="../../../sdk/web/simlab.d.ts" />
// The loop and the drawing both TypeScript N-body algorithms share: build
// the galaxies, step them (leapfrog, the algorithm's accelerations), and
// draw the stars as glowing points, added up into an image (so dense cores
// glow and faint tails show). Drag to pan, scroll to zoom. Every few
// seconds the console reports the energy error and the time a step took.

import { collidingGalaxies, energy, leapfrog, type Accelerate, type Bodies } from "./nbody.ts";

/** Light drawn into the frame before it is tone mapped, in device pixels. */
export interface Painter {
  /** A one-pixel outline of the rectangle from (left, top), clipped: its
   * pixels are raised to at least `rgb`. */
  outline(left: number, top: number, width: number, height: number, rgb: readonly [number, number, number]): void;
}

export interface Overlay {
  /** Extra light over the stars (Barnes-Hut draws its tree). Painting into
   * the light buffer rather than stroking paths on the canvas: WebKit's
   * OffscreenCanvas took about 35 ms a frame to stroke the tree's squares. */
  (paint: Painter, toScreen: (x: number, y: number) => [number, number], scale: number, lab: Lab): void;
}

export function sketch(accelerate: Accelerate, overlay?: Overlay): {
  setup: (lab: Lab) => void;
  draw: (lab: Lab) => void;
  pointer: (event: LabPointerEvent, lab: Lab) => void;
} {
  let bodies: Bodies;
  let built = "";
  let e0 = 0;
  let steps = 0;
  let image: ImageData;
  let light = new Float32Array(0);
  let view = { cx: 0, cy: 0, zoom: 1 };
  let dragging: { x: number; y: number } | null = null;
  let eps = 0.1;

  // Changing any of these starts the collision again.
  function key(lab: Lab): string {
    return [lab.params.stars, lab.params.pericentre, lab.params.spin, lab.params.disk, lab.params.softening].join(":");
  }

  function build(lab: Lab): void {
    built = key(lab);
    eps = Number(lab.params.softening ?? 0.1);
    bodies = collidingGalaxies(Number(lab.params.stars ?? 2000), eps, {
      pericentre: Number(lab.params.pericentre ?? 1.2),
      retrograde: String(lab.params.spin).startsWith("One"),
      disk: Number(lab.params.disk ?? 0.3),
    });
    accelerate(bodies, eps, Number(lab.params.theta ?? 0.5));
    e0 = energy(bodies, eps);
    steps = 0;
  }

  return {
    setup(lab: Lab): void {
      build(lab);
    },
    draw(lab: Lab): void {
      if (key(lab) !== built) build(lab);
      const theta = Number(lab.params.theta ?? 0.5);
      const dt = 0.01;
      const perFrame = Math.round(Number(lab.params.speed ?? 2));
      const started = performance.now();
      for (let s = 0; s < perFrame; s++) leapfrog(bodies, dt, accelerate, eps, theta);
      const stepMs = (performance.now() - started) / Math.max(perFrame, 1);
      steps += perFrame;
      if (steps > 0 && steps % 600 < perFrame && bodies.n <= 6000) {
        const e = energy(bodies, eps);
        console.log(`n-body: t = ${(steps * dt).toFixed(1)}, energy error ${(((e - e0) / Math.abs(e0)) * 100).toFixed(3)}%, ${stepMs.toFixed(1)} ms a step`);
      }

      // Stars, added up as light into a buffer, then tone mapped.
      const w = lab.width;
      const h = lab.height;
      const ctx = lab.ctx;
      if (!image || image.width !== w || image.height !== h) {
        image = ctx.createImageData(w, h);
        light = new Float32Array(w * h * 3);
      }
      light.fill(0);
      const scale = (Math.min(w, h) / 7) * view.zoom;
      const toScreen = (x: number, y: number): [number, number] => [w / 2 + (x - view.cx) * scale, h / 2 - (y - view.cy) * scale];
      // Each star is a splat a CSS pixel wide (pixelRatio device pixels).
      const size = Math.max(1, Math.round(lab.pixelRatio));
      const brightness = (1.2 * Math.sqrt(2000 / bodies.n)) / (size * size);
      for (let i = 0; i < bodies.n; i++) {
        const [sx, sy] = toScreen(bodies.x[i]!, bodies.y[i]!);
        const px = Math.floor(sx);
        const py = Math.floor(sy);
        if (px < 1 || py < 1 || px >= w - size || py >= h - size) continue;
        const g = bodies.galaxy[i]!;
        const r = g === 0 ? 1.0 : 0.45;
        const gg = 0.7;
        const bb = g === 0 ? 0.4 : 1.0;
        const big = bodies.m[i]! > 0.1 ? 8 : 1;
        for (let dy = 0; dy < size; dy++) {
          for (let dx = 0; dx < size; dx++) {
            const k = ((py + dy) * w + px + dx) * 3;
            light[k] = light[k]! + r * brightness * big;
            light[k + 1] = light[k + 1]! + gg * brightness * big;
            light[k + 2] = light[k + 2]! + bb * brightness * big;
          }
        }
      }
      if (overlay) {
        // Raises `count` pixels from light index `k`, `stride` apart, to at
        // least rgb (a maximum, not a sum: edges that several squares share
        // would otherwise stack up to white).
        const line = (k: number, count: number, stride: number, r: number, g: number, b: number): void => {
          for (let i = 0; i < count; i++, k += stride) {
            light[k] = Math.max(light[k]!, r);
            light[k + 1] = Math.max(light[k + 1]!, g);
            light[k + 2] = Math.max(light[k + 2]!, b);
          }
        };
        const painter: Painter = {
          outline(left, top, width, height, rgb) {
            const [r, g, b] = rgb;
            const x0 = Math.round(left);
            const y0 = Math.round(top);
            const x1 = Math.round(left + width);
            const y1 = Math.round(top + height);
            const xa = Math.max(x0, 0);
            const xb = Math.min(x1, w - 1);
            const ya = Math.max(y0 + 1, 0);
            const yb = Math.min(y1 - 1, h - 1);
            if (xb >= xa) {
              if (y0 >= 0 && y0 < h) line((y0 * w + xa) * 3, xb - xa + 1, 3, r, g, b);
              if (y1 >= 0 && y1 < h) line((y1 * w + xa) * 3, xb - xa + 1, 3, r, g, b);
            }
            if (yb >= ya) {
              if (x0 >= 0 && x0 < w) line((ya * w + x0) * 3, yb - ya + 1, 3 * w, r, g, b);
              if (x1 >= 0 && x1 < w) line((ya * w + x1) * 3, yb - ya + 1, 3 * w, r, g, b);
            }
          },
        };
        overlay(painter, toScreen, scale, lab);
      }
      const data = image.data;
      for (let p = 0, q = 0; p < w * h; p++, q += 3) {
        data[p * 4] = Math.min(255, 255 * (1 - Math.exp(-light[q]!)));
        data[p * 4 + 1] = Math.min(255, 255 * (1 - Math.exp(-light[q + 1]!)));
        data[p * 4 + 2] = Math.min(255, 255 * (1 - Math.exp(-light[q + 2]!)));
        data[p * 4 + 3] = 255;
      }
      ctx.putImageData(image, 0, 0);
    },
    pointer(event: LabPointerEvent, lab: Lab): void {
      const scale = (Math.min(lab.width, lab.height) / 7) * view.zoom;
      if (event.kind === "down") dragging = { x: event.x, y: event.y };
      else if (event.kind === "up" || event.kind === "leave") dragging = null;
      else if (event.kind === "move" && dragging) {
        view = { ...view, cx: view.cx - (event.x - dragging.x) / scale, cy: view.cy + (event.y - dragging.y) / scale };
        dragging = { x: event.x, y: event.y };
      } else if (event.kind === "wheel") {
        view = { ...view, zoom: Math.max(0.2, Math.min(20, view.zoom * (1 - (event.delta ?? 0) * 0.001))) };
      }
    },
  };
}
