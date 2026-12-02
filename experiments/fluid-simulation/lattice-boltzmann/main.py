"""Lattice Boltzmann (D2Q9, BGK) flow past obstacles, with NumPy.

Instead of solving the Navier-Stokes equations for velocity and pressure,
the Lattice Boltzmann method tracks *populations*: at every node of a grid,
f_i is the amount of fluid moving in direction c_i, for nine directions
(rest, four axes, four diagonals: D2Q9). Each step has two parts:

  streaming:  every population moves one node along its direction;
  collision:  at each node, the populations relax towards the Maxwell-
              Boltzmann equilibrium for the node's density and velocity,
              f_i += (f_i^eq - f_i) / tau      (BGK, one relaxation time).

Density and velocity are just the sums rho = sum f_i, rho u = sum f_i c_i.
The viscosity follows from tau: nu = (tau - 1/2) / 3. Walls bounce
populations straight back (no-slip). Fluid enters on the left at a fixed
speed and leaves on the right; top and bottom wrap.

Output: frames (output = "frames"), coloured by vorticity, speed, or smoke
injected at the inlet. Drag to draw walls.
"""

import time

import numpy as np

import simlab

NX, NY = 400, 160
U_IN = 0.1  # inflow speed, lattice units (well below the speed of sound, 1/sqrt(3))
FPS = 30
SCALE = 2  # frame pixels per node

# The nine directions, their weights, and each one's opposite.
C = np.array([[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]])
W = np.array([4 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 36, 1 / 36, 1 / 36, 1 / 36])
OPPOSITE = np.array([0, 3, 4, 1, 2, 7, 8, 5, 6])
# 32-bit floats: half the memory traffic of 64-bit, plenty of precision here.
DTYPE = np.float32
CX = C[:, 0, None, None].astype(DTYPE)
CY = C[:, 1, None, None].astype(DTYPE)
WEIGHTS = W[:, None, None].astype(DTYPE)


def equilibrium(rho, ux, uy):
    """f_i^eq: the second-order expansion of the Maxwell-Boltzmann
    distribution, which recovers Navier-Stokes at low Mach number."""
    cu = 3.0 * (CX * ux + CY * uy)
    usq = 1.5 * (ux * ux + uy * uy)
    return rho * WEIGHTS * (1.0 + cu + 0.5 * cu * cu - usq)


def obstacle_mask(kind):
    """Solid nodes for the chosen obstacle. Slightly off the centre line, so
    the wake breaks symmetry and starts shedding sooner."""
    y, x = np.mgrid[0:NY, 0:NX]
    cx, cy, r = NX // 5, NY // 2 + 2, NY // 10
    if kind == "Cylinder":
        return (x - cx) ** 2 + (y - cy) ** 2 < r * r
    if kind == "Flat plate":
        return (abs(x - cx) < 2) & (abs(y - cy) < int(1.4 * r))
    if kind == "Two cylinders":
        a = (x - cx) ** 2 + (y - cy + int(1.6 * r)) ** 2 < (0.8 * r) ** 2
        b = (x - cx - 2 * r) ** 2 + (y - cy - int(1.4 * r)) ** 2 < (0.8 * r) ** 2
        return a | b
    return np.zeros((NY, NX), bool)


def diverging(v, scale):
    """Blue-white-red for a signed value: vorticity."""
    t = np.clip(v / scale, -1.0, 1.0)[..., None]
    white = np.array([0.94, 0.94, 0.92])
    blue = np.array([0.13, 0.35, 0.75])
    red = np.array([0.80, 0.16, 0.14])
    return np.where(t < 0, white + (blue - white) * -t, white + (red - white) * t)


def sequential(v):
    """Dark blue to yellow, for a value in 0..1: speed."""
    t = np.clip(v, 0.0, 1.0)[..., None]
    stops = np.array([[0.05, 0.05, 0.15], [0.15, 0.35, 0.60], [0.30, 0.70, 0.60], [0.98, 0.90, 0.40]])
    pos = t * 3.0
    i = np.minimum(pos.astype(int), 2)
    f = pos - i
    return stops[i[..., 0]] * (1 - f) + stops[i[..., 0] + 1] * f


def advect(field, ux, uy):
    """Semi-Lagrangian transport of a passive tracer (the smoke), bilinear."""
    y, x = np.mgrid[0:NY, 0:NX].astype(DTYPE)
    sx = np.clip(x - ux, 0, NX - 1.001)
    sy = (y - uy) % NY
    # In 32-bit floats a tiny negative value modulo NY can round up to
    # exactly NY: wrap the index as well.
    x0, y0 = sx.astype(int), sy.astype(int) % NY
    fx, fy = sx - x0, sy - y0
    x1, y1 = np.minimum(x0 + 1, NX - 1), (y0 + 1) % NY
    return (field[y0, x0] * (1 - fx) * (1 - fy) + field[y0, x1] * fx * (1 - fy)
            + field[y1, x0] * (1 - fx) * fy + field[y1, x1] * fx * fy)


class Flow:
    def __init__(self, obstacle):
        self.solid = obstacle_mask(obstacle)
        ones = np.ones((NY, NX), DTYPE)
        # The flow starts uniform, with a small sideways ripple: a perfectly
        # symmetric start keeps a symmetric wake for a long time even where
        # it is unstable, and real flows are never that clean.
        y, x = np.mgrid[0:NY, 0:NX]
        ripple = (0.02 * U_IN * np.sin(2 * np.pi * x / NX * 3) * np.exp(-((y - NY / 2) / (NY / 6)) ** 2)).astype(DTYPE)
        self.f = equilibrium(ones, U_IN * ones, ripple)
        self.smoke = np.zeros((NY, NX), DTYPE)
        self.ux = np.zeros((NY, NX), DTYPE)
        self.uy = np.zeros((NY, NX), DTYPE)
        self.rho = ones

    def step(self, tau):
        f = self.f
        solid = self.solid
        # Streaming: each population moves one node along its direction.
        for i in range(1, 9):
            f[i] = np.roll(f[i], (C[i, 1], C[i, 0]), axis=(0, 1))
        # Walls: populations that streamed into a solid node go back the way
        # they came (full-way bounce-back, a no-slip wall). Saved now and put
        # back after the collision, which runs everywhere (cheaper than
        # masking the fluid nodes, which are almost all of them).
        bounced = f[OPPOSITE][:, solid]
        # Outflow on the right: copy the populations from one node upstream.
        f[:, :, -1] = f[:, :, -2]
        # Macroscopic density and velocity.
        rho = f.sum(axis=0)
        ux = np.einsum("ijk,i->jk", f, C[:, 0].astype(DTYPE)) / rho
        uy = np.einsum("ijk,i->jk", f, C[:, 1].astype(DTYPE)) / rho
        # Inflow on the left: fixed speed and density.
        rho[:, 0] = 1.0
        ux[:, 0] = U_IN
        uy[:, 0] = 0.0
        ux[solid] = 0.0
        uy[solid] = 0.0
        # Collision: relax towards equilibrium (BGK).
        feq = equilibrium(rho, ux, uy)
        f += (feq - f) * DTYPE(1.0 / tau)
        f[:, solid] = bounced
        f[:, :, 0] = feq[:, :, 0]
        self.rho, self.ux, self.uy = rho, ux, uy

    def colour(self, show):
        ux, uy = self.ux, self.uy
        if show == "Speed":
            rgb = sequential(np.hypot(ux, uy) / (2.0 * U_IN))
        elif show == "Smoke streaks":
            rgb = sequential(self.smoke * 0.9) * 0.4 + np.array([0.02, 0.02, 0.05]) + self.smoke[..., None] * np.array([0.9, 0.85, 0.75])
        else:
            curl = (np.roll(uy, -1, axis=1) - np.roll(uy, 1, axis=1)) - (np.roll(ux, -1, axis=0) - np.roll(ux, 1, axis=0))
            # The inlet and outlet columns have no neighbour beyond them
            # (np.roll would wrap one into the other).
            curl[:, 0] = curl[:, -1] = 0.0
            rgb = diverging(curl, 0.04)
        rgb[self.solid] = (0.12, 0.12, 0.14)
        return rgb


def main():
    lab = simlab.connect()
    frames = lab.frames(NX * SCALE, NY * SCALE)
    key = None
    flow = None
    drawing = None
    print(f"lattice boltzmann: {NX}x{NY} nodes, D2Q9", flush=True)
    while lab.running:
        started = time.perf_counter()
        for event in lab.poll():
            if isinstance(event, simlab.PointerEvent):
                if event.kind == "down":
                    drawing = (event.x / SCALE, event.y / SCALE)
                elif event.kind in ("up", "leave"):
                    drawing = None
                elif event.kind == "move" and drawing is not None:
                    drawing = (event.x / SCALE, event.y / SCALE)
        obstacle = lab.param("obstacle", "Cylinder")
        if key != obstacle or flow is None:
            flow = Flow(obstacle)
            key = obstacle
        if drawing is not None:
            y, x = np.ogrid[0:NY, 0:NX]
            wall = (x - drawing[0]) ** 2 + (y - drawing[1]) ** 2 < 3.5**2
            wall[:, :2] = False  # keep the inlet open
            flow.solid |= wall
        # Viscosity from the Reynolds number Re = U·D / nu, with D the
        # cylinder's diameter; tau = 3 nu + 1/2.
        reynolds = float(lab.param("reynolds", 150.0))
        nu = U_IN * (2 * (NY // 10)) / reynolds
        tau = 3.0 * nu + 0.5
        show = lab.param("show", "Vorticity")
        if not lab.paused:
            for _ in range(int(lab.param("speed", 8))):
                flow.step(tau)
            if show == "Smoke streaks":
                # Smoke enters at the inlet in thin bands, and is carried along.
                flow.smoke[:, :3] = (np.arange(NY) % 16 < 3)[:, None]
                flow.smoke = advect(flow.smoke, flow.ux * int(lab.param("speed", 8)), flow.uy * int(lab.param("speed", 8)))
        rgb = flow.colour(show)
        image = (np.clip(rgb, 0.0, 1.0) * 255).astype(np.uint8)
        frames.write(np.repeat(np.repeat(image, SCALE, axis=0), SCALE, axis=1))
        if not np.isfinite(flow.rho).all():
            print("the simulation went unstable; restarting (lower the Reynolds number)", flush=True)
            flow = None
            key = None
        spare = 1.0 / FPS - (time.perf_counter() - started)
        if spare > 0:
            time.sleep(spare)


if __name__ == "__main__":
    main()
