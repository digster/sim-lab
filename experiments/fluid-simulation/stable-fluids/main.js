// Stable Fluids: a web sketch (see docs/web-runtime.md). The solver is in
// fluid.js; this file sizes the grid to the pane, turns pointer drags into
// velocity and dye, runs two slow ambient jets, and draws the dye.
//
// Units: the box is 1 wide and 1 tall in the solver's coordinates (it
// scales by cell counts), and time is in seconds.

import { Fluid } from "./fluid.js";

let fluid;
let small;
let smallCtx;
let image;
let built = "";
let last = null;
let hue = 0;

/** A saturated colour from a hue in 0..1. */
function hsv(h) {
  const k = (n) => (n + h * 6) % 6;
  const f = (n) => 1 - Math.max(0, Math.min(k(n), 4 - k(n), 1));
  return [f(5), f(3), f(1)];
}

function build(lab) {
  const across = Number(lab.params.resolution) || 160;
  const w = across;
  const h = Math.max(16, Math.round((across * lab.height) / lab.width));
  fluid = new Fluid(w, h);
  small = new OffscreenCanvas(w, h);
  smallCtx = small.getContext("2d");
  image = smallCtx.createImageData(w, h);
  built = `${w}x${h}`;
  console.log(`stable fluids: ${w}×${h} cells`);
}

export function setup(lab) {
  build(lab);
}

export function resize(lab) {
  build(lab);
}

export function pointer(event, lab) {
  // Canvas pixels to cells.
  const x = (event.x / lab.width) * fluid.w + 0.5;
  const y = (event.y / lab.height) * fluid.h + 0.5;
  if (event.kind === "down") {
    last = [x, y];
    hue = (hue + 0.13) % 1;
  } else if (event.kind === "move" && lab.pointer.down && last) {
    const [dx, dy] = [x - last[0], y - last[1]];
    // The drag's speed in boxes per second, assuming about 60 pointer moves
    // a second (a drag of one cell per frame is 60 / w boxes per second);
    // a little under, so the fluid trails the pointer.
    fluid.splat(x, y, (dx / fluid.w) * 40, (dy / fluid.h) * 40, hsv(hue).map((c) => c * 2), 4);
    hue = (hue + 0.002) % 1;
    last = [x, y];
  } else if (event.kind === "up" || event.kind === "leave") {
    last = null;
  }
}

/** Two jets rising from the bottom, swaying and changing colour. */
function jets(lab) {
  const t = lab.time;
  for (const side of [-1, 1]) {
    const x = fluid.w * (0.5 + side * 0.28);
    const angle = -Math.PI / 2 + side * 0.35 + 0.35 * Math.sin(t * 0.7 + side);
    const speed = 12 / fluid.h;
    fluid.splat(x, fluid.h - 3, Math.cos(angle) * speed * fluid.h / fluid.w, Math.sin(angle) * speed, hsv((t * 0.05 + (side + 1) * 0.25) % 1).map((c) => c * 0.18), 3);
  }
}

export function draw(lab) {
  const across = Number(lab.params.resolution) || 160;
  if (built !== `${across}x${Math.max(16, Math.round((across * lab.height) / lab.width))}`) build(lab);
  if (lab.params.jets) jets(lab);
  const dt = Math.min(lab.delta || 1 / 60, 1 / 30);
  fluid.step(dt, Number(lab.params.viscosity), Number(lab.params.fade), Number(lab.params.iterations));

  // Dye to pixels, with a soft tone curve so dense dye does not clip.
  const data = image.data;
  for (let j = 1; j <= fluid.h; j++) {
    for (let i = 1; i <= fluid.w; i++) {
      const k = fluid.at(i, j);
      const o = ((j - 1) * fluid.w + (i - 1)) * 4;
      for (let c = 0; c < 3; c++) data[o + c] = 255 * (1 - Math.exp(-fluid.dye[c][k] * 1.5)) + 6;
      data[o + 3] = 255;
    }
  }
  smallCtx.putImageData(image, 0, 0);
  lab.ctx.imageSmoothingEnabled = true;
  lab.ctx.imageSmoothingQuality = "high";
  lab.ctx.drawImage(small, 0, 0, lab.width, lab.height);
}
