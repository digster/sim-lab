"""Multi-scale Turing patterns (Jonathan McCabe, 2010), with NumPy.

A Turing pattern needs a short-range activator and a longer-range
inhibitor: a cell that is a little above its neighbours grows if its close
surroundings agree more than its wider surroundings do. McCabe runs that
comparison at several scales at once. Every step, for each scale i:

    activator_i = blur(A, r_i),   inhibitor_i = blur(A, 2 r_i)
    variation_i = |activator_i - inhibitor_i|

Each cell picks the scale with the smallest variation (the one it is most
"in agreement" with) and moves a small step towards its activator:
A += step_i * sign(activator_i - inhibitor_i). A is then rescaled to -1..1.
Large scales lay out the big structure, small ones fill it with detail,
and the colour shows which scale is in charge where.

Blurs are Gaussian, done in frequency space: one forward FFT of A per step
and one inverse per scale (the patch is periodic, so the pattern tiles).
Output: frames (output = "frames") of a fixed-size patch.
"""

import time

import numpy as np

import simlab

WIDTH, HEIGHT = 640, 400
FPS = 30
# Activator radii in pixels, largest first; inhibitors are twice as wide.
RADII = [64.0, 32.0, 16.0, 8.0, 4.0, 2.0, 1.0]
# Step size per scale: larger scales move more, as in McCabe's examples.
STEPS = [0.05, 0.04, 0.03, 0.025, 0.02, 0.015, 0.01]

PALETTES = {
    "Lichen": [(0.93, 0.89, 0.72), (0.55, 0.69, 0.42), (0.20, 0.42, 0.36), (0.85, 0.62, 0.30), (0.42, 0.30, 0.45), (0.12, 0.20, 0.30), (0.95, 0.95, 0.95)],
    "Ember": [(1.0, 0.86, 0.55), (0.98, 0.55, 0.18), (0.80, 0.22, 0.12), (0.45, 0.08, 0.14), (0.20, 0.06, 0.18), (1.0, 0.95, 0.85), (0.6, 0.3, 0.6)],
    "Ice": [(0.92, 0.97, 1.0), (0.55, 0.80, 0.95), (0.25, 0.50, 0.80), (0.12, 0.22, 0.50), (0.40, 0.30, 0.70), (0.80, 0.90, 0.95), (0.10, 0.12, 0.25)],
}


def gaussian_filters(radii):
    """The Fourier transforms of Gaussian blurs of each radius (as sigma),
    on the periodic WIDTH x HEIGHT patch."""
    fy = np.fft.fftfreq(HEIGHT)[:, None]
    fx = np.fft.rfftfreq(WIDTH)[None, :]
    k2 = (2 * np.pi) ** 2 * (fx**2 + fy**2)
    return [np.exp(-0.5 * k2 * r * r) for r in radii]


def symmetrise(a, mode):
    """Averages the pattern with its mirror images."""
    if mode == "Mirror":
        return 0.5 * (a + a[:, ::-1])
    if mode == "Four-fold":
        return 0.25 * (a + a[:, ::-1] + a[::-1, :] + a[::-1, ::-1])
    return a


def main():
    lab = simlab.connect()
    frames = lab.frames(WIDTH, HEIGHT)
    rng = np.random.default_rng()
    a = rng.uniform(-1.0, 1.0, (HEIGHT, WIDTH))
    colour = np.zeros((HEIGHT, WIDTH, 3))
    activators = gaussian_filters(RADII)
    inhibitors = gaussian_filters([2.0 * r for r in RADII])
    drag = None
    print(f"turing patterns: {WIDTH}x{HEIGHT}, {len(RADII)} scales available", flush=True)
    while lab.running:
        started = time.perf_counter()
        for event in lab.poll():
            if isinstance(event, simlab.PointerEvent):
                if event.kind == "down":
                    drag = (event.x, event.y)
                elif event.kind in ("up", "leave"):
                    drag = None
                elif event.kind == "move" and drag is not None:
                    drag = (event.x, event.y)
        if lab.paused:
            time.sleep(0.05)
            continue

        n = int(lab.param("scales", 5))
        speed = float(lab.param("speed", 1.0))
        palette = np.array(PALETTES.get(lab.param("palette", "Lichen"), PALETTES["Lichen"]))
        # The scales in use: the n largest, so detail is added from the top.
        f = np.fft.rfft2(a)
        best_variation = np.full(a.shape, np.inf)
        best_step = np.zeros(a.shape)
        best_scale = np.zeros(a.shape, np.int64)
        for i in range(n):
            act = np.fft.irfft2(f * activators[i], s=a.shape)
            inh = np.fft.irfft2(f * inhibitors[i], s=a.shape)
            variation = np.abs(act - inh)
            better = variation < best_variation
            best_variation = np.where(better, variation, best_variation)
            best_step = np.where(better, np.sign(act - inh) * STEPS[i], best_step)
            best_scale = np.where(better, i, best_scale)
        a = a + best_step * speed
        # Pushing with the pointer: raise a disc under it.
        if drag is not None:
            x, y = drag
            yy, xx = np.ogrid[:HEIGHT, :WIDTH]
            a = np.where((xx - x) ** 2 + (yy - y) ** 2 < 15**2, 1.0, a)
        a = symmetrise(a, lab.param("symmetry", "None"))
        # Keep the values spread over -1..1.
        lo, hi = a.min(), a.max()
        a = (a - lo) / max(hi - lo, 1e-9) * 2.0 - 1.0

        # Colour: each cell drifts towards its scale's colour, and the
        # pattern's value shades it.
        colour += (palette[best_scale] - colour) * 0.08
        shade = 0.35 + 0.65 * (a[..., None] * 0.5 + 0.5)
        frames.write((np.clip(colour * shade, 0.0, 1.0) * 255).astype(np.uint8))

        spare = 1.0 / FPS - (time.perf_counter() - started)
        if spare > 0:
            time.sleep(spare)


if __name__ == "__main__":
    main()
