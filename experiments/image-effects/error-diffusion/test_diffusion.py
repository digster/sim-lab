"""Checks of the wavefront error diffusion against a plain pixel-by-pixel
loop, and of what error diffusion promises: local averages are kept."""

import numpy as np

from main import KERNELS, diffuse


def reference(image, levels, kernel):
    """The textbook loop: row by row, left to right."""
    taps, divisor, _ = KERNELS[kernel]
    work = image.astype(np.float64).copy()
    out = np.zeros_like(work)
    h, w, _ = work.shape
    n = levels - 1
    for y in range(h):
        for x in range(w):
            old = work[y, x].copy()
            new = np.round(np.clip(old, 0, 1) * n) / n
            out[y, x] = new
            for dx, dy, weight in taps:
                if 0 <= x + dx < w and y + dy < h:
                    work[y + dy, x + dx] += (old - new) * weight / divisor
    return out


def test_wavefronts_match_the_row_by_row_loop():
    rng = np.random.default_rng(3)
    image = rng.uniform(0, 1, (23, 31, 2))
    for kernel in KERNELS:
        for levels in (2, 4):
            assert np.allclose(diffuse(image, levels, kernel), reference(image, levels, kernel)), kernel


def test_a_flat_grey_keeps_its_average_away_from_the_edges():
    # Error pushed off the picture's edges is lost, so look inside.
    image = np.full((64, 64, 1), 0.3)
    for kernel in ("Floyd-Steinberg", "Jarvis-Judice-Ninke", "Stucki"):
        out = diffuse(image, 2, kernel)
        assert set(np.unique(out)) <= {0.0, 1.0}
        assert abs(out[8:-8, 8:-8].mean() - 0.3) < 0.005, (kernel, out.mean())


def test_atkinson_drops_a_quarter_of_the_error():
    # It passes on 6/8 of each error: mid greys drift (here darker).
    out = diffuse(np.full((64, 64, 1), 0.3), 2, "Atkinson")
    assert 0.23 < out[8:-8, 8:-8].mean() < 0.28
