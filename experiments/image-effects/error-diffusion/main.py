"""Error diffusion: dithering that passes each pixel's rounding error on to
the pixels not yet done.

Round a pixel to the nearest available level and it is off by some error
e. Floyd and Steinberg (1976) push that error onto the neighbours still to
be rounded, in fixed shares (7/16 right, 3/16 below-left, 5/16 below, 1/16
below-right), so it is made up for nearby and the average over any small
area stays right. The result has no repeating pattern (unlike ordered
dithering) and keeps fine detail; its texture is a fine, fairly even
stipple. Other kernels spread the error further (Jarvis, Judice and Ninke,
1976; Stucki, 1981) for smoother but softer results, or pass on only 3/4 of
it (Atkinson, for the original Macintosh) for higher contrast.

Each pixel needs its neighbours above and to the left finished first: the
filter is sequential, which is why it is the one image effect here that is
not a shader. It is not as sequential as it looks, though: pixel (x, y)
only waits for pixels whose x + k·y is smaller (k = 2 for Floyd-Steinberg
and Atkinson, 3 for the wider kernels), so all pixels on one line
x + k·y = t can be done at once. NumPy then needs only about width + k·height
steps, each over a whole "wavefront" of pixels.

Output: a still (output = "image"), the dithered picture at `pixel` screen
pixels per dot, redone when a parameter changes.
"""

import os
import time

import numpy as np

import simlab

PICTURES = {"Mountains": "mountains.png", "Clouds": "clouds.png", "Black hole": "black-hole.png"}

# Kernels: (dx, dy, weight) to the pixels not yet done; and the wavefront
# slope k that keeps every target later than its source (dx + k·dy > 0).
KERNELS = {
    "Floyd-Steinberg": ([(1, 0, 7), (-1, 1, 3), (0, 1, 5), (1, 1, 1)], 16, 2),
    "Atkinson": ([(1, 0, 1), (2, 0, 1), (-1, 1, 1), (0, 1, 1), (1, 1, 1), (0, 2, 1)], 8, 2),
    "Jarvis-Judice-Ninke": (
        [(1, 0, 7), (2, 0, 5), (-2, 1, 3), (-1, 1, 5), (0, 1, 7), (1, 1, 5), (2, 1, 3),
         (-2, 2, 1), (-1, 2, 3), (0, 2, 5), (1, 2, 3), (2, 2, 1)], 48, 3),
    "Stucki": (
        [(1, 0, 8), (2, 0, 4), (-2, 1, 2), (-1, 1, 4), (0, 1, 8), (1, 1, 4), (2, 1, 2),
         (-2, 2, 1), (-1, 2, 2), (0, 2, 4), (1, 2, 2), (2, 2, 1)], 42, 3),
}


def diffuse(image, levels, kernel):
    """Error-diffuses `image` ((h, w, c) floats in 0..1) to `levels` levels
    per channel, wavefront by wavefront. Returns the quantised image."""
    taps, divisor, k = KERNELS[kernel]
    h, w, _ = image.shape
    work = image.astype(np.float64).copy()
    out = np.zeros_like(work)
    n = levels - 1
    ys, xs = np.mgrid[0:h, 0:w]
    order = xs + k * ys
    # Pixels grouped by wavefront t = x + k·y.
    flat = np.argsort(order, axis=None, kind="stable")
    counts = np.bincount(order.ravel(), minlength=order.max() + 1)
    starts = np.concatenate([[0], np.cumsum(counts)])
    fy, fx = np.divmod(flat, w)
    for t in range(len(counts)):
        sel = slice(starts[t], starts[t + 1])
        y, x = fy[sel], fx[sel]
        old = work[y, x]
        new = np.round(np.clip(old, 0.0, 1.0) * n) / n
        out[y, x] = new
        err = old - new
        for dx, dy, weight in taps:
            tx, ty = x + dx, y + dy
            ok = (tx >= 0) & (tx < w) & (ty < h)
            # Distinct pixels on one wavefront never share a target with the
            # same tap, so plain indexed addition is safe.
            work[ty[ok], tx[ok]] += err[ok] * (weight / divisor)
    return out


def settings(lab):
    return {
        "picture": lab.param("picture", "Mountains"),
        "kernel": lab.param("kernel", "Floyd-Steinberg"),
        "levels": int(lab.param("levels", 2)),
        "colour": bool(lab.param("colour", False)),
        "pixel": int(lab.param("pixel", 2)),
        "show": lab.param("show", "Dithered"),
    }


def render(s, here):
    picture = simlab.load_png(os.path.join(here, "..", "shared", PICTURES.get(s["picture"], "mountains.png")))
    rgb = picture[..., :3].astype(np.float64) / 255.0
    # Dither a picture `pixel` times smaller, then blow each dot up again,
    # so the dots are big enough to see.
    p = max(s["pixel"], 1)
    h, w = rgb.shape[0] // p, rgb.shape[1] // p
    small = rgb[: h * p, : w * p].reshape(h, p, w, p, 3).mean(axis=(1, 3))
    if not s["colour"]:
        small = (small @ np.array([0.2126, 0.7152, 0.0722]))[..., None]
    if s["show"] == "Original":
        result = small
    elif s["show"] == "Rounded (no dithering)":
        n = s["levels"] - 1
        result = np.round(small * n) / n
    else:
        result = diffuse(small, s["levels"], s["kernel"])
    if result.shape[2] == 1:
        result = np.repeat(result, 3, axis=2)
    big = np.repeat(np.repeat(result, p * 2, axis=0), p * 2, axis=1)
    return (np.clip(big, 0, 1) * 255 + 0.5).astype(np.uint8)


def main():
    lab = simlab.connect()
    here = os.path.dirname(os.path.abspath(__file__))
    current = None
    while lab.running:
        lab.poll()
        s = settings(lab)
        if s != current:
            current = s
            started = time.perf_counter()
            lab.image(render(s, here))
            print(f"error diffusion: {s['kernel']}, {s['levels']} levels, {s['picture']}: "
                  f"{time.perf_counter() - started:.2f} s", flush=True)
        time.sleep(0.1)


if __name__ == "__main__":
    main()
