"""FFT Ocean: Tessendorf's statistical ocean, on the CPU with NumPy.

Each frame:
1. evolve the spectrum: h(k, t) = h0(k) e^{iwt} + conj(h0(-k)) e^{-iwt},
   with deep-water dispersion w = sqrt(g |k|);
2. one batched inverse FFT gives the height, its slopes, and the
   derivatives of the horizontal (choppy) displacement;
3. shade from above: Fresnel sky reflection, sun glints, light scattered in
   the crests, and foam where the Jacobian of the choppy displacement
   falls (the surface is folding over).

The patch is periodic, so it tiles seamlessly to any frame size.
Reference: J. Tessendorf, "Simulating Ocean Water" (2001).
"""

import time

import numpy as np

import simlab

N = 256  # grid points per side
L = 250.0  # patch size in metres
G = 9.81
FPS = 30

lab = simlab.connect()

# Wave vectors in numpy's FFT order.
freqs = np.fft.fftfreq(N, d=1.0 / N)
KX, KZ = np.meshgrid(2 * np.pi * freqs / L, 2 * np.pi * freqs / L, indexing="xy")
K = np.hypot(KX, KZ)
K_SAFE = np.where(K == 0, 1.0, K)
OMEGA = np.sqrt(G * K)

# Fixed noise, so changing the wind reshapes the sea instead of reshuffling it.
rng = np.random.default_rng(7)
XI = (rng.standard_normal((N, N)) + 1j * rng.standard_normal((N, N))) / np.sqrt(2)


def minus_k(field):
    """field(-k) in FFT order."""
    return np.roll(np.flip(field, axis=(0, 1)), 1, axis=(0, 1))


def initial_spectrum(wind_speed, wind_angle):
    """h0(k) from the Phillips spectrum, scaled to a realistic sea state."""
    wind = np.array([np.cos(wind_angle), np.sin(wind_angle)])
    largest = wind_speed**2 / G
    alignment = (KX * wind[0] + KZ * wind[1]) / K_SAFE
    p = np.exp(-1.0 / (K_SAFE * largest) ** 2) / K_SAFE**4 * alignment**2
    p *= np.exp(-((K_SAFE * 0.6) ** 2))  # damp waves shorter than a few metres (they only sparkle)
    p[alignment < 0] *= 0.07  # little energy against the wind
    p[K == 0] = 0.0
    h0 = XI * np.sqrt(p / 2)
    # Scale so the significant wave height matches Pierson-Moskowitz.
    target = 0.22 * wind_speed**2 / G
    height = np.fft.ifft2(h0 + np.conj(minus_k(h0))).real
    return h0 * (target / (4 * height.std() + 1e-12))


def fields(h0, h0_minus_conj, t):
    """Height, slopes and choppy-displacement derivatives at time t."""
    phase = np.exp(1j * OMEGA * t)
    hk = h0 * phase + h0_minus_conj * np.conj(phase)
    stack = np.stack(
        [
            hk,  # height
            1j * KX * hk,  # dh/dx
            1j * KZ * hk,  # dh/dz
            KX * KX / K_SAFE * hk,  # dDx/dx
            KZ * KZ / K_SAFE * hk,  # dDz/dz
            KX * KZ / K_SAFE * hk,  # dDx/dz
        ]
    )
    return np.fft.ifft2(stack, axes=(1, 2)).real


def shade(f, choppiness, sun_height):
    """RGB in 0..1 for every grid point (float32)."""
    height, sx, sz, jxx, jzz, jxz = f
    # Slopes are exaggerated for shading: at this scale real slopes barely
    # tilt the normal, and the waves would read as flat.
    n = np.stack([-sx * 2.0, np.ones_like(sx), -sz * 2.0], axis=-1).astype(np.float32)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    # Looking down at a slant, so the Fresnel reflection varies with the waves.
    view = np.array([0.0, 0.55, 0.835], np.float32)
    elevation = np.radians(sun_height)
    # The view is orthographic (one view direction everywhere), so a sun in
    # the mirror direction would glint across the whole frame. Behind the
    # viewer, only steep facets catch it.
    sun = np.array([0.35 * np.cos(elevation), np.sin(elevation), 0.94 * np.cos(elevation)], np.float32)
    sun /= np.linalg.norm(sun)

    cos_view = np.clip(n @ view, 0.0, 1.0)
    fresnel = (0.02 + 0.98 * (1.0 - cos_view) ** 5)[..., None]
    reflect = 2 * cos_view[..., None] * n - view
    up = np.clip(reflect[..., 1], 0.0, 1.0)[..., None]
    sky = (1 - up) * np.array([0.72, 0.82, 0.92], np.float32) + up * np.array([0.20, 0.40, 0.68], np.float32)
    glint = (np.clip(reflect @ sun, 0.0, 1.0) ** 200 * 1.2)[..., None]

    crest = np.clip(height / (np.abs(height).max() + 1e-6) + 0.2, 0.0, 1.0)[..., None]
    lit = np.clip(n @ sun, 0.0, 1.0)[..., None]
    deep = np.array([0.01, 0.07, 0.13], np.float32)
    scatter = deep + crest * np.array([0.03, 0.17, 0.16], np.float32) * (0.4 + 0.6 * lit)
    color = scatter * (1 - fresnel) + sky * fresnel + glint * np.array([1.0, 0.92, 0.8], np.float32)

    # Jacobian of the choppy displacement: below ~0.45 the surface folds.
    lam = choppiness
    jacobian = (1 + lam * jxx) * (1 + lam * jzz) - (lam * jxz) ** 2
    foam = np.clip((0.45 - jacobian) * 2.0, 0.0, 1.0)
    # Soften single-cell foam into patches.
    foam = (foam + np.roll(foam, 1, 0) + np.roll(foam, -1, 0) + np.roll(foam, 1, 1) + np.roll(foam, -1, 1)) / 3.0
    foam = np.clip(foam, 0.0, 1.0)[..., None].astype(np.float32)
    color = color * (1 - foam) + np.array([0.9, 0.94, 0.96], np.float32) * foam
    return color / (color + 0.6) * 1.6  # same tone curve as the other seeds


def upsample(c):
    """2x bilinear, wrapping (the patch is periodic)."""
    right = np.roll(c, -1, axis=1)
    down = np.roll(c, -1, axis=0)
    diag = np.roll(right, -1, axis=0)
    out = np.empty((2 * N, 2 * N, 3), c.dtype)
    out[0::2, 0::2] = c
    out[0::2, 1::2] = (c + right) / 2
    out[1::2, 0::2] = (c + down) / 2
    out[1::2, 1::2] = (c + right + down + diag) / 4
    return out


def main():
    width, height = lab.size
    height_px = 480
    width_px = int(np.clip(round(height_px * width / max(height, 1)), 320, 1280))
    frames = lab.frames(width_px, height_px)
    rows = np.arange(height_px) % (2 * N)
    cols = np.arange(width_px) % (2 * N)
    print(f"fft ocean: {N}x{N} grid over {L:.0f} m, frames {width_px}x{height_px}", flush=True)

    wind_angle = np.radians(25.0)
    key = None
    t = 0.0
    last = time.perf_counter()
    drag = None
    while lab.running:
        for event in lab.poll():
            if isinstance(event, simlab.PointerEvent):
                if event.kind == "down":
                    drag = (event.x, event.y)
                elif event.kind in ("up", "leave"):
                    drag = None
                elif event.kind == "move" and drag is not None:
                    dx, dy = event.x - drag[0], event.y - drag[1]
                    if dx * dx + dy * dy > 16:
                        wind_angle = np.arctan2(dy, dx)
        wind = float(lab.param("windSpeed", 11.0))
        if key != (wind, wind_angle):
            h0 = initial_spectrum(wind, wind_angle)
            h0_minus_conj = np.conj(minus_k(h0))
            key = (wind, wind_angle)

        now = time.perf_counter()
        if not lab.paused:
            t += now - last
        last = now

        color = shade(fields(h0, h0_minus_conj, t), float(lab.param("choppiness", 0.9)), float(lab.param("sunHeight", 35.0)))
        tile = (np.clip(upsample(color), 0.0, 1.0) * 255).astype(np.uint8)
        frames.write(tile[np.ix_(rows, cols)])

        spare = 1.0 / FPS - (time.perf_counter() - now)
        if spare > 0:
            time.sleep(spare)


if __name__ == "__main__":
    main()
