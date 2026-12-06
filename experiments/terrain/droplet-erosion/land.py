"""The starting mountain range, the same formula as ../shared/land.glsl's
`startingHeight` (gradient-noise fBm on a broad dome), in NumPy float32 so
the Python algorithm erodes the same land the shader algorithms do (up to
the GPU's rounding)."""

import numpy as np

F = np.float32


def _fract(x):
    return x - np.floor(x)


def hash22(px, py):
    """Two pseudo-random numbers in 0..1 per point (GLSL's hash22)."""
    qx = _fract(px * F(0.1031))
    qy = _fract(py * F(0.1030))
    qz = _fract(px * F(0.0973))
    d = qx * (qy + F(33.33)) + qy * (qz + F(33.33)) + qz * (qx + F(33.33))
    qx, qy, qz = qx + d, qy + d, qz + d
    return _fract((qx + qy) * qz), _fract((qx + qz) * qy)


def gradient_noise(px, py):
    """Perlin-style gradient noise, about -1..1."""
    ix, iy = np.floor(px), np.floor(py)
    fx, fy = px - ix, py - iy
    ux = fx * fx * fx * (fx * (fx * F(6) - F(15)) + F(10))
    uy = fy * fy * fy * (fy * (fy * F(6) - F(15)) + F(10))

    def corner(ox, oy):
        gx, gy = hash22(ix + F(ox), iy + F(oy))
        return (gx * 2 - 1) * (fx - F(ox)) + (gy * 2 - 1) * (fy - F(oy))

    a, b, c, d = corner(0, 0), corner(1, 0), corner(0, 1), corner(1, 1)
    return F(1.4) * ((a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy)


def starting_height(n):
    """Heights (world units) on an n x n grid covering uv 0..1 at texel
    centres, row j = v, column i = u (as a GLSL buffer of that size)."""
    t = (np.arange(n, dtype=F) + F(0.5)) / F(n)
    u, v = np.meshgrid(t, t)
    px, py = u * F(5), v * F(5)
    h = np.zeros_like(u)
    amp = F(1)
    for _ in range(5):
        h += amp * gradient_noise(px, py)
        px, py = px * F(2.03) + F(13.1), py * F(2.03) + F(7.7)
        amp *= F(0.4)
    dome = 1 - F(1.6) * ((u - F(0.5)) ** 2 + (v - F(0.5)) ** 2)
    return np.maximum(F(2.2) * dome + F(1.6) * h, F(0)).astype(F)
