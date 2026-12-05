"""Draws shared/street.png, the night street seen through the window in
every Water on Glass algorithm: a dark sky with a city glow, a row of
buildings with lit windows, street lamps, neon signs, car lights and their
reflections on a wet road. Procedural (seeded), so the picture is the lab's
own; run it again to redraw it:

    uv run --project ../../../sdk/python python make_street.py

Everything is drawn in linear light with additive glows, then tone-mapped
and encoded as sRGB, so blurring it (the shaders read its mip levels)
looks like an out-of-focus photograph: bright lights stay bright blobs.
"""

import numpy as np

import simlab

W, H = 1280, 800
rng = np.random.default_rng(7)
y, x = np.mgrid[0:H, 0:W].astype(np.float32)
img = np.zeros((H, W, 3), np.float32)
horizon = 0.56 * H

# Sky: deep blue at the top, a warm city glow at the horizon.
t = np.clip(y / horizon, 0, 1)[..., None]
img += (1 - t) * np.array([0.004, 0.006, 0.02]) + t * np.array([0.05, 0.03, 0.035])

# Buildings: a row of rectangles of random heights, dark, with lit windows.
xs = 0
while xs < W:
    w = int(rng.integers(70, 190))
    top = int(horizon - rng.integers(90, 380))
    shade = rng.uniform(0.006, 0.014)
    img[top:int(horizon) + 40, xs:xs + w] = [shade, shade * 0.95, shade * 1.2]
    cols, rows = max(2, w // 22), max(3, (int(horizon) - top) // 26)
    warm = rng.random() < 0.7
    for r in range(rows):
        for c in range(cols):
            if rng.random() < 0.38:
                wx, wy = xs + 8 + c * 22, top + 12 + r * 26
                hue = np.array([1.0, 0.62, 0.25]) if warm else np.array([0.55, 0.75, 1.0])
                img[wy:wy + 12, wx:wx + 10] += hue * rng.uniform(0.25, 0.9)
    xs += w + int(rng.integers(0, 12))

# Road below the horizon: dark, wet.
road = y > horizon + 40
img[road] = [0.008, 0.008, 0.01]


def glow(cx, cy, colour, radius, power):
    """An additive light: a bright core and a soft halo."""
    d2 = (x - cx) ** 2 + (y - cy) ** 2
    img[...] += np.array(colour) * power * (np.exp(-d2 / (2 * radius**2)) + 0.08 * np.exp(-d2 / (2 * (radius * 4) ** 2)))[..., None]


# Street lamps along the road, receding to the right.
for i in range(7):
    cx = 120 + i * 190 + rng.uniform(-20, 20)
    cy = horizon - 120 + i * 8
    glow(cx, cy, [1.0, 0.7, 0.35], 4.0 + 1.5 * (6 - i) / 6, 9.0)
# Neon signs.
for cx, cy, colour in [(300, horizon - 60, [1.0, 0.2, 0.6]), (860, horizon - 140, [0.2, 0.9, 1.0]), (1100, horizon - 40, [0.6, 1.0, 0.3])]:
    for k in range(-3, 4):
        glow(cx + k * 9, cy, colour, 3.0, 2.2)
# Cars: pairs of white headlights and red tail lights on the road.
for i in range(9):
    cx, cy = rng.uniform(40, W - 40), horizon + 60 + rng.uniform(0, 140)
    near = (cy - horizon) / 200
    colour = [1.0, 0.95, 0.85] if rng.random() < 0.5 else [1.0, 0.08, 0.04]
    for side in (-1, 1):
        glow(cx + side * 14 * (0.6 + near), cy, colour, 2.5 + 2 * near, 6.0)

# Reflections on the wet road: the scene above, mirrored about the road's
# edge, smeared vertically and dimmed.
edge = int(horizon + 40)
above = img[edge - (H - edge):edge][::-1].copy()
kernel = np.exp(-np.linspace(-3, 3, 41) ** 2)
kernel /= kernel.sum()
smeared = np.apply_along_axis(lambda col: np.convolve(col, kernel, mode="same"), 0, above)
img[edge:] += 0.35 * smeared[: H - edge]

# Tone map (Reinhard on luminance) and encode as display values.
lum = img @ np.array([0.2126, 0.7152, 0.0722])
img *= (1 / (1 + lum))[..., None] * 1.6
out = np.clip(img, 0, 1) ** (1 / 2.2)
rgb = (out * 255 + 0.5).astype(np.uint8)
with open("street.png", "wb") as f:
    f.write(simlab.encode_png(rgb))
print("wrote street.png", rgb.shape)
