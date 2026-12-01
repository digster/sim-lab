// The wave equation on a grid, with two height buffers.
//
// Each step, a cell's new height is half the sum of its four neighbours
// minus its height one step ago: it moves toward their average and keeps
// its momentum. That is the discrete wave equation with the wave speed at
// its stable limit (c·dt/dx = 1/√2). Damping takes a little energy out each
// step so ripples fade.

export class HeightField {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.current = new Float32Array(width * height);
    this.previous = new Float32Array(width * height);
  }

  step(damping) {
    const { width: w, height: h, current, previous } = this;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        // The old height is read before its cell is overwritten.
        const next = (current[i - 1] + current[i + 1] + current[i - w] + current[i + w]) * 0.5 - previous[i];
        previous[i] = next * damping;
      }
    }
    // The buffer just written is the new present.
    this.previous = current;
    this.current = previous;
  }

  /** A smooth bump of `strength` with `radius` (cells) around (cx, cy). */
  drop(cx, cy, radius, strength) {
    const { width: w, height: h, current } = this;
    const r = Math.max(1, radius);
    for (let y = Math.max(1, Math.floor(cy - r)); y <= Math.min(h - 2, Math.ceil(cy + r)); y++) {
      for (let x = Math.max(1, Math.floor(cx - r)); x <= Math.min(w - 2, Math.ceil(cx + r)); x++) {
        const d = Math.hypot(x - cx, y - cy) / r;
        if (d < 1) current[y * w + x] += strength * 0.5 * (1 + Math.cos(Math.PI * d));
      }
    }
  }
}
