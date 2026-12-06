"""Checks of the particle-mesh code: it starts from exactly the stars the
TypeScript algorithms start from; its forces match the direct sum away from
the grid scale; the zero padding keeps the galaxies isolated (no pull from
copies wrapped around the box); momentum is kept, and the energy error
stays small over a collision.

Run with `--report`-style output: `uv run --with pytest pytest -s` prints
the measured numbers the README quotes."""

import numpy as np

from main import BOX, DT, Bodies, Mesh, colliding_galaxies, energy, leapfrog


def direct(b, eps):
    """Accelerations by the direct sum, with the same softened kernel."""
    dx = b.x[None, :] - b.x[:, None]
    dy = b.y[None, :] - b.y[:, None]
    inv = (dx * dx + dy * dy + eps * eps) ** -1.5
    np.fill_diagonal(inv, 0.0)
    return (inv * dx) @ b.m, (inv * dy) @ b.m


def test_the_same_stars_as_the_typescript_galaxies():
    # Values printed by collidingGalaxies(400, 0.1, { pericentre: 1.5,
    # retrograde: true, disk: 0.4 }) in ../shared/nbody.ts.
    b = colliding_galaxies(400, 0.1, 1.5, True, 0.4)
    expected = {
        1: (-2.9700748647048516, 0.011541382974889942, 0.09520979979212774, 0.465723387267309),
        7: (-3.0321805963126556, 0.05828311637131787, -0.7267936006671671, -0.8006298327770376),
        199: (-2.6649628585680967, 1.1140222155416555, -0.5776916274289841, 0.07594358093920081),
        201: (3.0172502577393527, -0.04199350464930963, -1.2402170117696376, -0.16010303992755634),
        399: (3.443759513979885, -1.065992239394436, -1.2404328543518743, -0.1650729138571946),
    }
    for i, values in expected.items():
        assert np.allclose((b.x[i], b.y[i], b.vx[i], b.vy[i]), values, rtol=1e-10, atol=1e-12), i
    assert b.m[0] == 0.6 and b.m[200] == 0.6


def test_forces_match_the_direct_sum():
    eps = 0.1
    b = colliding_galaxies(2000, eps)
    ax, ay = direct(b, eps)
    for cells, limit in ((256, 0.03), (512, 0.02)):
        px, py, _, _ = Mesh(cells, eps).accelerate(b)
        err = np.hypot(px - ax, py - ay) / np.hypot(ax, ay)
        print(f"\nmesh {cells}: force error median {np.median(err):.2%}, mean {err.mean():.2%}, 99th percentile {np.percentile(err, 99):.2%}")
        assert np.median(err) < limit


def test_two_masses_attract_as_isolated_bodies():
    # Two unit masses near opposite edges of the box: a periodic grid would
    # also pull each towards the other's copy across the edge, nearly
    # cancelling the force; the padded one gives plain 1/r².
    eps = 0.1
    b = Bodies(2)
    b.x[:] = (-0.45 * BOX, 0.45 * BOX)
    b.m[:] = 1.0
    ax, _, _, _ = Mesh(256, eps).accelerate(b)
    d = 0.9 * BOX
    exact = d / (d * d + eps * eps) ** 1.5
    print(f"\nedge to edge: {ax[0]:.6f} against {exact:.6f}")
    assert abs(ax[0] / exact - 1) < 0.01
    assert abs(ax[1] / -exact - 1) < 0.01


def test_momentum_and_energy_over_a_collision():
    eps = 0.1
    b = colliding_galaxies(2000, eps)
    mesh = Mesh(256, eps)
    p0 = np.array([np.sum(b.m * b.vx), np.sum(b.m * b.vy)])
    scale = np.sum(b.m * np.hypot(b.vx, b.vy))
    e0 = energy(b, eps)
    ax, ay, _, _ = mesh.accelerate(b)
    worst = 0.0
    for step in range(1200):  # t = 12: through the closest approach and out
        ax, ay, _, _ = leapfrog(b, mesh, ax, ay, DT)
        if step % 200 == 199:
            worst = max(worst, abs((energy(b, eps) - e0) / e0))
    p1 = np.array([np.sum(b.m * b.vx), np.sum(b.m * b.vy)])
    drift = np.hypot(*(p1 - p0)) / scale
    print(f"\nover t = 12: momentum change {drift:.2e} of Σm|v|, worst energy error {worst:.3%}")
    assert drift < 1e-3
    assert worst < 0.02
