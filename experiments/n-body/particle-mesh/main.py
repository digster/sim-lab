"""Particle-mesh gravity: two colliding galaxies, forces from a grid and FFTs.

The direct sum adds up every pair of stars (N² work); Barnes-Hut lumps
distant ones together (N log N). A particle-mesh code never looks at pairs
at all. Each step:

  1. deposit:   spread every star's mass over the four grid nodes around it
                (cloud-in-cell: weights by how close it is to each);
  2. potential: the potential on the grid is the mass convolved with gravity's
                Green's function, G(r) = -1/sqrt(r² + ε²). A convolution is a
                product in Fourier space, so: FFT the mass, multiply by the
                FFT of G, inverse FFT. The grid is doubled and zero-padded
                first (Hockney and Eastwood), so the galaxies feel only each
                other and not copies of themselves wrapped around the box;
  3. force:     minus the gradient of the potential, by central differences;
  4. interpolate: each star reads the force from the same four nodes, with
                the same weights it deposited with (which makes the force of
                star A on B equal and opposite to B's on A: momentum is kept);
  5. move:      leapfrog (kick, drift, kick), as in the other algorithms.

The cost is one deposit and one interpolation per star plus two FFTs of the
grid: about N + M log M for M grid nodes, so it handles tens of thousands
of stars in NumPy. The price: no detail smaller than a grid cell. The mesh
is the softening.

The stars here are a flat sheet with ordinary 3D gravity (a force falling
as 1/r²), like the TypeScript algorithms, so the Green's function is the 3D
one sampled in the plane, not the 2D Poisson equation's logarithm.

Output: frames, the stars added up as light; optionally the mesh's mass or
potential underneath. Drag to pan, scroll to zoom.
"""

from __future__ import annotations

import math
import time

import numpy as np

import simlab

WIDTH, HEIGHT = 1200, 750
FPS = 30
DT = 0.01
#: The mesh covers -BOX/2..BOX/2 in x and y. Stars beyond it feel the
#: mesh's whole mass as one point at its centre of mass, and add nothing.
BOX = 16.0


# --- The starting galaxies: the same recipe and the same random numbers as
# --- ../shared/nbody.ts, so the same star count starts from the same stars.


def mulberry32(seed: int):
    """The small seeded generator of ../shared/nbody.ts (`random`), bit for
    bit: JavaScript's 32-bit integer arithmetic, done modulo 2³²."""
    a = seed & 0xFFFFFFFF

    def imul(x: int, y: int) -> int:
        return (x * y) & 0xFFFFFFFF

    def next_value() -> float:
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF
        t = a
        t = imul(t ^ (t >> 15), t | 1)
        t ^= (t + imul(t ^ (t >> 7), t | 61)) & 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296

    return next_value


class Bodies:
    """Positions, velocities, masses, and which galaxy each star began in."""

    def __init__(self, n: int):
        self.n = n
        self.x = np.zeros(n)
        self.y = np.zeros(n)
        self.vx = np.zeros(n)
        self.vy = np.zeros(n)
        self.m = np.zeros(n)
        self.galaxy = np.zeros(n, np.uint8)


def colliding_galaxies(
    n: int, eps: float, pericentre: float = 1.2, retrograde: bool = False, disk: float = 0.3, seed: int = 1
) -> Bodies:
    """Two disk galaxies on a parabolic collision course: a central mass
    (bulge and dark halo) and an exponential disk of stars on circular
    orbits each. See `collidingGalaxies` in ../shared/nbody.ts."""
    b = Bodies(n)
    rand = mulberry32(seed)
    half = n // 2
    separation, total = 6.0, 2.0
    speed = math.sqrt(2 * total / separation)
    angular = math.sqrt(2 * total * pericentre)
    vt = angular / separation
    vr = -math.sqrt(max(speed * speed - vt * vt, 0.0))
    for g in range(2):
        sign = -0.5 if g == 0 else 0.5
        cx, cy = sign * separation, 0.0
        cvx, cvy = sign * vr, sign * vt
        first, last = (0, half) if g == 0 else (half, n)
        count = last - first
        b.x[first], b.y[first] = cx, cy
        b.vx[first], b.vy[first] = cvx, cvy
        b.m[first] = 1 - disk
        b.galaxy[first] = g
        star_mass = disk / (count - 1)
        radii = []
        for _ in range(1, count):
            while True:
                r = -0.25 * math.log(rand() * rand())
                if 0.03 <= r <= 1.2:
                    break
            radii.append(r)
        radii.sort()
        spin = -1 if (g == 1 and retrograde) else 1
        # Positions first; the speeds need every star in place.
        r = np.array(radii)
        theta = np.array([rand() * 2 * math.pi for _ in range(1, count)])
        stars = slice(first + 1, last)
        b.x[stars] = cx + r * np.cos(theta)
        b.y[stars] = cy + r * np.sin(theta)
        b.m[stars] = star_mass
        b.galaxy[stars] = g
        # Each star on a circular orbit: v² = r × the galaxy's inward pull at r.
        pull = inward_pull(b, first, last, cx, cy, eps)
        v = np.sqrt(r * np.interp(r, REACH * np.arange(RINGS + 1) / RINGS, pull))
        b.vx[stars] = cvx - spin * v * np.sin(theta)
        b.vy[stars] = cvy + spin * v * np.cos(theta)
    return b


#: Circles the inward pull is measured on, points around each, and the
#: largest radius (the disk's edge): as in ../shared/nbody.ts.
RINGS, AROUND, REACH = 48, 16, 1.2


def inward_pull(b: Bodies, first: int, last: int, cx: float, cy: float, eps: float) -> np.ndarray:
    """A galaxy's inward pull averaged around circles of radius k/48 of
    REACH, from all its bodies (`inwardPull` in ../shared/nbody.ts: a flat
    disk does not pull like a ball of the same mass, and starting stars at
    the ball's speeds makes rings)."""
    radius = REACH * np.arange(1, RINGS + 1) / RINGS
    angle = 2 * np.pi * np.arange(AROUND) / AROUND
    c, s = np.cos(angle), np.sin(angle)
    px = (cx + radius[:, None] * c).ravel()
    py = (cy + radius[:, None] * s).ravel()
    fx = np.zeros(px.size)
    fy = np.zeros(px.size)
    # In chunks of sources: a 768 x 100,000 table would be 600 MB.
    for start in range(first, last, 4096):
        stop = min(start + 4096, last)
        dx = b.x[None, start:stop] - px[:, None]
        dy = b.y[None, start:stop] - py[:, None]
        r2 = dx * dx + dy * dy + eps * eps
        f = b.m[None, start:stop] / (r2 * np.sqrt(r2))
        fx += (dx * f).sum(axis=1)
        fy += (dy * f).sum(axis=1)
    inward = -(fx.reshape(RINGS, AROUND) * c + fy.reshape(RINGS, AROUND) * s).mean(axis=1)
    return np.concatenate([[0.0], inward])


# --- The mesh.


class Mesh:
    """A `cells` × `cells` grid over the box, and gravity's Green's function
    transformed once (it only depends on the grid and the softening)."""

    def __init__(self, cells: int, eps: float):
        self.cells = cells
        self.h = BOX / cells
        # The Green's function on the doubled grid, laid out the way a
        # circular convolution wants it: separation d cells at index d, and
        # -d at index 2·cells - d. With the mass in one quarter and zeros
        # elsewhere, no separation that occurs ever wraps.
        n2 = 2 * cells
        d = np.arange(n2)
        d = np.where(d < cells, d, d - n2) * self.h
        r2 = d[:, None] ** 2 + d[None, :] ** 2
        self.green = np.fft.rfft2(-1.0 / np.sqrt(r2 + eps * eps))

    def weights(self, x: np.ndarray, y: np.ndarray):
        """Cloud-in-cell: each star's lower-left node (i, j), its fractions
        towards the next node (fx, fy), and whether its square of four nodes
        is on the mesh. Node (i, j) sits at the centre of cell (i, j)."""
        u = (x + BOX / 2) / self.h - 0.5
        v = (y + BOX / 2) / self.h - 0.5
        i = np.floor(u).astype(np.int64)
        j = np.floor(v).astype(np.int64)
        inside = (i >= 0) & (j >= 0) & (i < self.cells - 1) & (j < self.cells - 1)
        return i, j, u - i, v - j, inside

    def deposit(self, b: Bodies, cic) -> np.ndarray:
        """Mass on each node, as a [row j, column i] array."""
        i, j, fx, fy, inside = cic
        n = self.cells
        i, j, fx, fy, m = i[inside], j[inside], fx[inside], fy[inside], b.m[inside]
        k = j * n + i
        mass = np.bincount(k, m * (1 - fx) * (1 - fy), n * n)
        mass += np.bincount(k + 1, m * fx * (1 - fy), n * n)
        mass += np.bincount(k + n, m * (1 - fx) * fy, n * n)
        mass += np.bincount(k + n + 1, m * fx * fy, n * n)
        return mass.reshape(n, n)

    def potential(self, mass: np.ndarray) -> np.ndarray:
        """φ = mass ⊛ G, by FFT on the zero-padded grid."""
        n = self.cells
        padded = np.zeros((2 * n, 2 * n))
        padded[:n, :n] = mass
        return np.fft.irfft2(np.fft.rfft2(padded) * self.green, padded.shape)[:n, :n]

    def accelerate(self, b: Bodies) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
        """Every star's acceleration; also the mass and potential grids, for
        drawing."""
        cic = self.weights(b.x, b.y)
        i, j, fx, fy, inside = cic
        mass = self.deposit(b, cic)
        phi = self.potential(mass)
        # g = -∇φ by central differences (one-sided at the mesh's edge).
        gy, gx = np.gradient(-phi, self.h)
        ax = np.zeros(b.n)
        ay = np.zeros(b.n)
        ii, jj, ffx, ffy = i[inside], j[inside], fx[inside], fy[inside]
        for g, out in ((gx, ax), (gy, ay)):
            out[inside] = (
                g[jj, ii] * (1 - ffx) * (1 - ffy)
                + g[jj, ii + 1] * ffx * (1 - ffy)
                + g[jj + 1, ii] * (1 - ffx) * ffy
                + g[jj + 1, ii + 1] * ffx * ffy
            )
        # Stars off the mesh: the mesh's mass as one point.
        outside = ~inside
        if outside.any():
            total = mass.sum()
            centre = (BOX / 2 - self.h / 2) * -1 + self.h * np.arange(self.cells)
            mx = (mass.sum(axis=0) * centre).sum() / total
            my = (mass.sum(axis=1) * centre).sum() / total
            dx = mx - b.x[outside]
            dy = my - b.y[outside]
            r3 = (dx * dx + dy * dy) ** 1.5
            ax[outside] = total * dx / r3
            ay[outside] = total * dy / r3
        return ax, ay, mass, phi


def leapfrog(b: Bodies, mesh: Mesh, ax: np.ndarray, ay: np.ndarray, dt: float):
    """Kick, drift, kick. Returns the new accelerations and grids."""
    b.vx += 0.5 * dt * ax
    b.vy += 0.5 * dt * ay
    b.x += dt * b.vx
    b.y += dt * b.vy
    ax, ay, mass, phi = mesh.accelerate(b)
    b.vx += 0.5 * dt * ax
    b.vy += 0.5 * dt * ay
    return ax, ay, mass, phi


# --- Drawing.

#: Star colours by galaxy, in linear light (the same as the TypeScript view).
COLOURS = np.array([[1.0, 0.7, 0.4], [0.45, 0.7, 1.0]])


class Picture:
    """The stars as light added up into an image, tone mapped; the mesh's
    mass or potential underneath if asked for. Drag pans, the wheel zooms."""

    def __init__(self):
        self.cx = 0.0
        self.cy = 0.0
        self.zoom = 1.0
        self.dragging = None
        self.out = np.full((HEIGHT, WIDTH, 4), 255, np.uint8)

    def scale(self) -> float:
        return HEIGHT / 7 * self.zoom

    def pointer(self, event):
        if event.kind == "down":
            self.dragging = (event.x, event.y)
        elif event.kind in ("up", "leave"):
            self.dragging = None
        elif event.kind == "move" and self.dragging is not None:
            s = self.scale()
            self.cx -= (event.x - self.dragging[0]) / s
            self.cy += (event.y - self.dragging[1]) / s
            self.dragging = (event.x, event.y)
        elif event.kind == "wheel":
            self.zoom = min(20.0, max(0.2, self.zoom * (1 - (event.delta or 0.0) * 0.001)))

    def backdrop(self, mesh: Mesh, grid: np.ndarray, show: str) -> np.ndarray:
        """The grid as a dim colour under the stars, sampled nearest so each
        cell shows as a square: the force knows nothing finer."""
        s = self.scale()
        wx = self.cx + (np.arange(WIDTH) + 0.5 - WIDTH / 2) / s
        wy = self.cy - (np.arange(HEIGHT) + 0.5 - HEIGHT / 2) / s
        ci = np.floor((wx + BOX / 2) / mesh.h).astype(np.int64)
        cj = np.floor((wy + BOX / 2) / mesh.h).astype(np.int64)
        on = ((cj >= 0) & (cj < mesh.cells))[:, None] & ((ci >= 0) & (ci < mesh.cells))[None, :]
        values = grid[np.clip(cj, 0, mesh.cells - 1)[:, None], np.clip(ci, 0, mesh.cells - 1)[None, :]]
        if show.startswith("Stars and the mesh's mass"):
            # Mass per cell on a log scale: one star's worth to a core's.
            t = np.log10(np.maximum(values, 1e-9) / 1e-6) / 5
            colour = np.clip(t, 0, 1)[..., None] * np.array([0.10, 0.16, 0.30])
        else:
            # Potential: bands every 0.1, so the wells' shapes show.
            t = np.clip(-values / 3.0, 0, 1)
            bands = 0.5 + 0.5 * np.cos(2 * np.pi * values / 0.1)
            colour = (t * (0.6 + 0.4 * bands))[..., None] * np.array([0.25, 0.12, 0.30])
        return (colour * on[..., None]).astype(np.float32)

    def render(self, b: Bodies, light_per_star: float, backdrop: np.ndarray | None) -> np.ndarray:
        s = self.scale()
        px = np.floor(WIDTH / 2 + (b.x - self.cx) * s).astype(np.int64)
        py = np.floor(HEIGHT / 2 - (b.y - self.cy) * s).astype(np.int64)
        on = (px >= 0) & (py >= 0) & (px < WIDTH) & (py < HEIGHT)
        k = py[on] * WIDTH + px[on]
        # The central masses are drawn brighter, as in the other algorithms.
        weight = np.where(b.m[on] > 0.1, 8.0, 1.0) * light_per_star
        light = np.empty((HEIGHT * WIDTH, 3), np.float32)
        colour = COLOURS[b.galaxy[on]]
        for c in range(3):
            light[:, c] = np.bincount(k, weight * colour[:, c], HEIGHT * WIDTH)
        # Tone map, 1 - e^(-light), in 32-bit floats (half the memory
        # traffic: drawing costs more than a step here).
        rgb = -np.expm1(-light.reshape(HEIGHT, WIDTH, 3))
        if backdrop is not None:
            rgb = rgb + backdrop * (1 - rgb)
        # Straight into an RGBA frame, so the SDK need not add alpha.
        self.out[..., :3] = np.clip(rgb * 255, 0, 255)
        return self.out


def energy(b: Bodies, eps: float) -> float:
    """Total energy by the direct sum (O(N²): only for small runs and the
    tests), with the same softened potential as the Green's function."""
    kinetic = 0.5 * np.sum(b.m * (b.vx**2 + b.vy**2))
    potential = 0.0
    for start in range(0, b.n, 512):
        stop = min(start + 512, b.n)
        dx = b.x[start:stop, None] - b.x[None, :]
        dy = b.y[start:stop, None] - b.y[None, :]
        pair = b.m[start:stop, None] * b.m[None, :] / np.sqrt(dx * dx + dy * dy + eps * eps)
        # Count each pair once: only j > i.
        idx = np.arange(start, stop)[:, None]
        potential -= np.sum(np.where(np.arange(b.n)[None, :] > idx, pair, 0.0))
    return float(kinetic + potential)


def main():
    lab = simlab.connect()
    frames = lab.frames(WIDTH, HEIGHT)
    picture = Picture()
    key = None
    b = mesh = None
    ax = ay = mass = phi = None
    steps = 0
    e0 = 0.0
    while lab.running:
        started = time.perf_counter()
        for event in lab.poll():
            if isinstance(event, simlab.PointerEvent):
                picture.pointer(event)
        stars = int(lab.param("stars", 50000))
        eps = float(lab.param("softening", 0.1))
        cells = int(str(lab.param("mesh", "256")))
        wanted = (stars, float(lab.param("pericentre", 1.2)), str(lab.param("spin", "")),
                  float(lab.param("disk", 0.3)), eps, cells)
        if wanted != key:
            key = wanted
            t0 = time.perf_counter()
            b = colliding_galaxies(stars, eps, wanted[1], wanted[2].startswith("One"), wanted[3])
            mesh = Mesh(cells, eps)
            ax, ay, mass, phi = mesh.accelerate(b)
            steps = 0
            e0 = energy(b, eps) if stars <= 5000 else 0.0
            print(f"particle-mesh: {stars} stars on a {cells}x{cells} mesh "
                  f"(cell {mesh.h:.4f}, softening {eps}), set up in {time.perf_counter() - t0:.2f} s", flush=True)
        if not lab.paused:
            per_frame = int(lab.param("speed", 2))
            t0 = time.perf_counter()
            for _ in range(per_frame):
                ax, ay, mass, phi = leapfrog(b, mesh, ax, ay, DT)
            steps += per_frame
            if per_frame and steps % 600 < per_frame:
                ms = (time.perf_counter() - t0) * 1000 / per_frame
                note = ""
                if e0:
                    note = f", energy error {(energy(b, eps) - e0) / abs(e0) * 100:.3f}%"
                print(f"particle-mesh: t = {steps * DT:.1f}, {ms:.1f} ms a step{note}", flush=True)
        show = str(lab.param("show", "Stars"))
        backdrop = None
        if show != "Stars":
            backdrop = picture.backdrop(mesh, mass if "mass" in show else phi, show)
        frames.write(picture.render(b, 1.2 * math.sqrt(2000 / b.n), backdrop))
        spare = 1.0 / FPS - (time.perf_counter() - started)
        if spare > 0:
            time.sleep(spare)


if __name__ == "__main__":
    main()
