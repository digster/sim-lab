"""Droplet erosion: hydraulic erosion one raindrop at a time.

Instead of simulating a sheet of water on the whole grid (as Hydraulic
Erosion does), follow single drops of water across the terrain (Hans
Theobald Beyer, "Implementation of a method for hydraulic erosion", 2015,
the method popularised by Sebastian Lague). Each drop:

1. reads the height and slope under it (bilinear interpolation between the
   four grid points around it);
2. turns downhill, keeping some of its old direction (`inertia`);
3. moves one cell that way;
4. works out how much sediment it could carry,
   capacity = max(drop in height, a minimum) * speed * water * `capacity`;
5. if it carries more than that, or has gone uphill (into a pit), drops some
   onto the four grid points around where it was; otherwise it picks up
   some, taken from a disc of cells around it (`radius`) so it cannot dig a
   one-cell hole;
6. speeds up going down and slows going up, and loses a little water.

A drop dies after 30 steps, when it stops, or when it leaves the map; what
it still carries is dropped where it dies (inside the map), so soil is only
lost off the edges. Thousands of drops run at once in NumPy arrays, all
taking their steps in lockstep; erosion and deposition from all of them
are summed with `bincount`.

Lockstep has one trap. A drop may dig at most the drop in height ahead of
it (so it never digs below where it is going), but if twenty drops stand on
the same cell in the same step, each sees the same slope and together they
dig twenty times that: pits, which pull in more drops, which dig deeper.
Drops run one after another would each see the ground the previous one
left. So drops sharing a cell in a step share one drop's worth of digging
(and of filling pits), as if they had come one at a time.

The map is the same starting range as the shader algorithms
(../shared/land.glsl's startingHeight, ported in land.py), 256 x 256 cells,
shown from above with hill shading. Output: frames (output = "frames").
Press and hold on the map to rain on that spot.
"""

import time

import numpy as np

import simlab
from land import starting_height

F = np.float32

N = 256  # cells per side
SCALE = 3  # screen pixels per cell
WORLD = 20.0  # world units across (as the shader algorithms)
CELL = WORLD / N
PEAK = 3.1  # highest point of the starting range
LIFETIME = 30
GRAVITY = 4.0
MIN_CAPACITY = 0.01
SUN = np.array([-0.6, 0.45, 0.35]) / np.linalg.norm([-0.6, 0.45, 0.35])


def brush(radius):
    """The cells a drop erodes around it: offsets within `radius` of the
    grid point below it, weighted by closeness (weights sum to 1)."""
    r = int(np.ceil(radius))
    dy, dx = np.mgrid[-r : r + 1, -r : r + 1]
    w = np.maximum(radius - np.hypot(dx, dy), 0.0)
    keep = w > 0
    return dx[keep], dy[keep], w[keep] / w[keep].sum()


def sample(height, x, y):
    """Height and gradient at points (x, y) in cells, by bilinear
    interpolation of the four grid points around each (Beyer, eq. 4)."""
    ix = np.clip(x.astype(np.int64), 0, N - 2)
    iy = np.clip(y.astype(np.int64), 0, N - 2)
    fx, fy = x - ix, y - iy
    flat = height.ravel()
    i = iy * N + ix
    h00, h10, h01, h11 = flat[i], flat[i + 1], flat[i + N], flat[i + N + 1]
    gx = (h10 - h00) * (1 - fy) + (h11 - h01) * fy
    gy = (h01 - h00) * (1 - fx) + (h11 - h10) * fx
    h = h00 * (1 - fx) * (1 - fy) + h10 * fx * (1 - fy) + h01 * (1 - fx) * fy + h11 * fx * fy
    return h, gx, gy


class Drops:
    """A batch of drops, as arrays (one entry per drop)."""

    def __init__(self, rng, count, around=None):
        if around is None:
            self.x = rng.uniform(0, N - 1, count)
            self.y = rng.uniform(0, N - 1, count)
        else:
            # Rain on the pointer: a disc 10 cells across.
            a = rng.uniform(0, 2 * np.pi, count)
            r = 10 * np.sqrt(rng.uniform(0, 1, count))
            self.x = np.clip(around[0] + r * np.cos(a), 0, N - 1.001)
            self.y = np.clip(around[1] + r * np.sin(a), 0, N - 1.001)
        self.dx = np.zeros(count)
        self.dy = np.zeros(count)
        self.speed = np.ones(count)
        self.water = np.ones(count)
        self.sediment = np.zeros(count)


def deposit_at(change, x, y, amount):
    """Adds `amount` at points (x, y), split over the four grid points around
    each by bilinear weights."""
    ix = np.clip(x.astype(np.int64), 0, N - 2)
    iy = np.clip(y.astype(np.int64), 0, N - 2)
    fx, fy = x - ix, y - iy
    i = iy * N + ix
    idx = np.concatenate([i, i + 1, i + N, i + N + 1])
    w = np.concatenate([(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy])
    change += np.bincount(idx, weights=np.tile(amount, 4) * w, minlength=N * N).reshape(N, N)


def run_batch(height, visits, drops, s):
    """Runs a batch of drops to the end of their lives, changing `height`
    (normalised: world height / PEAK) in place. Returns the soil lost off
    the map's edges."""
    bx, by, bw = s["brush"]
    lost = 0.0
    alive = np.arange(drops.x.size)
    for _ in range(LIFETIME):
        if alive.size == 0:
            break
        x, y = drops.x[alive], drops.y[alive]
        h, gx, gy = sample(height, x, y)
        # Turn downhill, keeping some of the old direction.
        dx = drops.dx[alive] * s["inertia"] - gx * (1 - s["inertia"])
        dy = drops.dy[alive] * s["inertia"] - gy * (1 - s["inertia"])
        length = np.hypot(dx, dy)
        moving = length > 1e-9
        dx = np.where(moving, dx / np.maximum(length, 1e-9), 0.0)
        dy = np.where(moving, dy / np.maximum(length, 1e-9), 0.0)
        nx, ny = x + dx, y + dy
        # Where drops ran, weighted by how fast (the "Droplet paths" view):
        # slow drops pooling in hollows would otherwise outshine the gullies.
        np.add.at(visits, (y.astype(np.int64), x.astype(np.int64)), drops.speed[alive])

        inside = moving & (nx >= 0) & (nx < N - 1) & (ny >= 0) & (ny < N - 1)
        nh = np.where(inside, sample(height, np.clip(nx, 0, N - 1.001), np.clip(ny, 0, N - 1.001))[0], h)
        dh = nh - h
        speed, water, sediment = drops.speed[alive], drops.water[alive], drops.sediment[alive]
        capacity = np.maximum(-dh * speed * water * s["capacity"], MIN_CAPACITY)

        # Drops on the same cell this step share one drop's worth of
        # digging and pit-filling (see the top of the file).
        ix, iy = np.round(x).astype(np.int64), np.round(y).astype(np.int64)
        centre = np.clip(iy, 0, N - 1) * N + np.clip(ix, 0, N - 1)
        share = 1.0 / np.bincount(centre, minlength=N * N)[centre]

        change = np.zeros((N, N))
        # Deposit: over capacity, or uphill (fill the pit, at most to level).
        drop = (sediment > capacity) | (dh > 0)
        put = np.where(dh > 0, np.minimum(dh * share, sediment), (sediment - capacity) * s["deposition"])
        put = np.where(drop & inside, put, 0.0)
        deposit_at(change, x, y, put)
        # Erode: under capacity, never deeper than the drop in height (so a
        # drop cannot dig below where it is going), and never below sea
        # level (height 0): the base level rivers cut down to. Without it,
        # the edges, where drops leave the map, would cut down for ever and
        # the trench would eat its way inwards.
        take = np.minimum(np.minimum((capacity - sediment) * s["erosion"], -dh), np.maximum(nh, 0.0)) * share
        take = np.where(~drop & inside, np.maximum(take, 0.0), 0.0)
        cx, cy = ix[:, None] + bx[None, :], iy[:, None] + by[None, :]
        ok = (cx >= 0) & (cx < N) & (cy >= 0) & (cy < N)
        weights = np.where(ok, bw[None, :], 0.0)
        weights /= np.maximum(weights.sum(axis=1, keepdims=True), 1e-12)
        idx = np.where(ok, cy * N + cx, 0)
        change -= np.bincount(idx.ravel(), weights=(take[:, None] * weights).ravel(), minlength=N * N).reshape(N, N)
        height += change
        sediment = sediment - put + take

        # Speed up downhill, slow uphill; lose water.
        speed = np.sqrt(np.maximum(speed * speed - dh * GRAVITY, 0.0))
        water = water * (1 - s["evaporation"])

        # Drops that stopped drop their load here; those leaving lose it.
        ending = ~inside
        leaving = ending & moving
        lost += float(sediment[leaving].sum())
        stuck = ending & ~moving
        if stuck.any():
            change = np.zeros((N, N))
            deposit_at(change, x[stuck], y[stuck], sediment[stuck])
            height += change

        drops.x[alive], drops.y[alive] = nx, ny
        drops.dx[alive], drops.dy[alive] = dx, dy
        drops.speed[alive], drops.water[alive], drops.sediment[alive] = speed, water, sediment
        alive = alive[inside]
    # The end of their lives: drop what they carry where they are.
    if alive.size:
        change = np.zeros((N, N))
        deposit_at(change, drops.x[alive], drops.y[alive], drops.sediment[alive])
        height += change
    return lost


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def land_colour(level, ny):
    """../shared/land.glsl's landColor, for arrays: grass low, dirt higher,
    rock on steep slopes, snow high where it can lie."""
    slope = 1 - ny
    grass, dirt = np.array([0.16, 0.24, 0.08], F), np.array([0.34, 0.27, 0.18], F)
    rock, snow = np.array([0.3, 0.28, 0.27], F), np.array([0.85, 0.88, 0.92], F)
    t = (smooth(0.25, 0.5, level) * 0.7 + smooth(0.08, 0.16, slope) * 0.3)[..., None]
    col = grass + (dirt - grass) * t
    col += (rock - col) * smooth(0.2, 0.35, slope)[..., None]
    col += (snow - col) * (smooth(0.68, 0.8, level) * smooth(0.4, 0.2, slope))[..., None]
    return col


# The shaders' tone curve (ACES-style) and display gamma, as a table: a
# lookup per channel instead of a power per channel keeps frames fast.
_LEVELS = 4096
_TONE_MAX = 4.0
_x = np.linspace(0.0, _TONE_MAX, _LEVELS)
_TONE = (np.clip((_x * (2.51 * _x + 0.03)) / (_x * (2.43 * _x + 0.59) + 0.14), 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)


def finish(col):
    i = np.clip(col * ((_LEVELS - 1) / _TONE_MAX), 0, _LEVELS - 1).astype(np.int32)
    return _TONE[i]


def upsample(a):
    """Bilinear interpolation of an N x N field to the screen's
    (N * SCALE)^2 pixels, so shading and contours are smooth rather than
    drawn in SCALE x SCALE blocks."""
    t = (np.arange(N * SCALE, dtype=F) + F(0.5)) / F(SCALE) - F(0.5)
    i = np.clip(np.floor(t).astype(np.int64), 0, N - 2)
    f = np.clip(t - i, 0.0, 1.0).astype(F)
    a = a.astype(F)
    rows = a[i] * (1 - f)[:, None] + a[i + 1] * f[:, None]
    return rows[:, i] * (1 - f)[None, :] + rows[:, i + 1] * f[None, :]


def render(height, start, visits, show, contours):
    """One frame: the map from above, lit by the shaders' sun and sky."""
    # Slopes from the grid (central differences), then interpolated: the
    # slope of interpolated heights would jump at every cell's edge and
    # shade each cell as a little facet.
    gy, gx = (upsample(g) for g in np.gradient(height * PEAK, CELL))
    world = upsample(height * PEAK)
    # Normal of the surface y = h(x, z): (-dh/dx, 1, -dh/dz), normalised.
    inv = 1 / np.sqrt(gx * gx + gy * gy + 1)
    ny = inv
    sun = np.maximum((-gx * F(SUN[0]) + F(SUN[1]) - gy * F(SUN[2])) * inv, 0)[..., None]
    if show == "Erosion and deposition":
        change = np.clip((world - upsample(start * PEAK)) / F(0.4), -1, 1)[..., None]
        grey = np.array([0.6, 0.6, 0.6], F)
        lowered = grey + (np.array([0.85, 0.15, 0.1], F) - grey) * -change
        raised = grey + (np.array([0.1, 0.3, 0.9], F) - grey) * change
        col = np.where(change < 0, lowered, raised) * (F(0.25) + F(0.75) * sun)
    elif show == "Droplet paths":
        # Recent speed-weighted visits on a log scale, from the median cell
        # (black: drops touch nearly every slope) to the busiest 0.5%
        # (white), so the paths drops gather into stand out.
        v = np.log(visits + 1e-3)
        low, top = np.percentile(v, [50, 99.5])
        density = upsample(np.clip((v - low) / max(top - low, 1e-6), 0.0, 1.0) ** 1.5)
        col = (F(0.03) + F(0.2) * sun) + density[..., None] * np.array([0.5, 1.0, 2.0], F)
    else:
        light = sun * np.array([1.0, 0.92, 0.8], F) + (F(0.5) + F(0.5) * ny)[..., None] * np.array([0.12, 0.16, 0.24], F)
        col = land_colour(world / F(PEAK), ny) * light
    if contours:
        # A thin line every 0.25 world units of height: where the height is
        # within about a pixel of a multiple of 0.25.
        band = world / F(0.25)
        pixel = np.maximum(np.hypot(gx, gy) * F(CELL / SCALE / 0.25), F(1e-6))
        line = np.abs(band - np.round(band)) < F(0.5) * pixel
        col *= np.where(line, F(0.72), F(1.0))[..., None]
    return finish(col)


def settings(lab):
    return {
        "inertia": float(lab.param("inertia", 0.05)),
        "capacity": float(lab.param("capacity", 4.0)),
        "erosion": float(lab.param("erosion", 0.3)),
        "deposition": float(lab.param("deposition", 0.3)),
        "evaporation": float(lab.param("evaporation", 0.01)),
        "brush": brush(float(lab.param("radius", 3.0))),
        "budget": int(lab.param("droplets", 150)) * 1000,
        "batch": int(lab.param("batch", 2000)),
    }


def main():
    lab = simlab.connect()
    frames = lab.frames(N * SCALE, N * SCALE)
    rng = np.random.default_rng(1)
    start = starting_height(N).astype(np.float64) / PEAK
    height = start.copy()
    visits = np.zeros((N, N))
    done = 0
    lost = 0.0
    pointer = None
    pressed = False
    reported = False
    # The last frame drawn and what it showed, redrawn only when that changes.
    frame, drawn = None, None
    version = 0
    started = time.perf_counter()
    print(f"droplet erosion: {N}x{N} cells", flush=True)
    while lab.running:
        for event in lab.poll():
            if isinstance(event, simlab.PointerEvent):
                if event.kind == "down":
                    pressed = True
                elif event.kind in ("up", "leave"):
                    pressed = False
                if event.kind in ("down", "move"):
                    pointer = (event.x / SCALE, event.y / SCALE)
        s = settings(lab)
        show = lab.param("show", "Shaded relief")
        contours = bool(lab.param("contours", True))
        raining = pressed and pointer is not None
        working = not lab.paused and (done < s["budget"] or raining)
        if working:
            drops = Drops(rng, s["batch"], around=pointer if raining else None)
            lost += run_batch(height, visits, drops, s)
            visits *= 0.9  # the paths view shows recent drops
            done += 0 if raining else s["batch"]
            version += 1
        elif done >= s["budget"] and not reported:
            volume = PEAK * CELL * CELL  # world volume of one cell's unit of height
            eroded = float(np.maximum(start - height, 0).sum()) * volume
            laid = float(np.maximum(height - start, 0).sum()) * volume
            print(f"droplet erosion: {done} drops in {time.perf_counter() - started:.0f} s; "
                  f"{eroded:.2f} cubic units eroded, {laid:.2f} laid down, {lost * volume:.2f} carried off the edges",
                  flush=True)
            reported = True
        if drawn != (version, show, contours):
            frame, drawn = render(height, start, visits, show, contours), (version, show, contours)
        frames.write(frame)
        if not working:
            time.sleep(1 / 30)


if __name__ == "__main__":
    main()
