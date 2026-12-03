"""Buddhabrot and Nebulabrot: where escaping orbits of z -> z^2 + c go.

The Mandelbrot picture colours each c by how long its orbit takes to escape.
The Buddhabrot (Melinda Green, 1993) asks a different question: of all the
c whose orbit escapes, which points of the plane do those orbits pass
through? Pick c at random, iterate; if it escapes within the limit, add one
to every pixel the orbit visited. The density of visits, after millions of
orbits, is the figure. Points that never escape are skipped (they would
pile up on the set's attracting cycles); counting only those instead gives
the Anti-Buddhabrot.

The Nebulabrot runs three limits at once (red: the full limit, green: a
tenth of it, blue: a fortieth): short orbits draw the soft outer glow,
long ones the fine filaments.

Output is a still (output = "image"), rewritten about once a second as
samples accumulate, until the sample budget is spent. Changing a parameter
starts over. Everything is vectorised with NumPy: orbits are iterated in
batches, and the active set shrinks as orbits escape.
"""

import time

import numpy as np

import simlab

SIZE = 900  # the image is SIZE x SIZE pixels
# The region sampled and drawn: re -2.1..1.1, im -1.6..1.6 (a square).
RE = (-2.1, 1.1)
IM = (-1.6, 1.6)
BATCH = 250_000
WRITE_EVERY = 1.0  # seconds between images


def in_main_bulbs(c):
    """True where c lies in the main cardioid or the period-2 bulb: those
    orbits never escape, so they can be skipped without iterating."""
    x, y = c.real, c.imag
    q = (x - 0.25) ** 2 + y * y
    cardioid = q * (q + (x - 0.25)) <= 0.25 * y * y
    bulb = (x + 1.0) ** 2 + y * y <= 0.0625
    return cardioid | bulb


def escape_steps(c, limit):
    """How many steps each orbit takes to leave |z| > 2 (-1: it did not,
    within `limit`). Orbits that escape are dropped from the working set,
    so the cost follows the orbits still running."""
    steps = np.full(c.shape, -1, np.int32)
    index = np.arange(c.size)
    z = np.zeros_like(c)
    cc = c.copy()
    for k in range(limit):
        z = z * z + cc
        out = (z.real * z.real + z.imag * z.imag) > 4.0
        if out.any():
            steps[index[out]] = k + 1
            keep = ~out
            index, z, cc = index[keep], z[keep], cc[keep]
            if index.size == 0:
                break
    return steps


def accumulate(hist, c, length, sitting):
    """Adds points 2..length[i] of each orbit of c[i] to `hist`. The first
    point, z1 = c, is skipped: it is spread evenly over the region and would
    only fog the picture. Orbits are sorted longest first, so at step k the
    ones still running are a prefix of the arrays."""
    if c.size == 0:
        return
    order = np.argsort(-length)
    c, length = c[order], length[order]
    descending = -length  # ascending, for searchsorted
    z = np.zeros_like(c)
    scale_re = SIZE / (RE[1] - RE[0])
    scale_im = SIZE / (IM[1] - IM[0])
    for k in range(int(length[0])):
        # How many orbits are longer than k steps.
        alive = int(np.searchsorted(descending, -k, side="left"))
        if alive == 0:
            break
        z[:alive] = z[:alive] * z[:alive] + c[:alive]
        if k == 0:
            continue
        zz = z[:alive]
        col_re = ((zz.real - RE[0]) * scale_re).astype(np.int64)
        col_im = ((zz.imag - IM[0]) * scale_im).astype(np.int64)
        # Sitting: the real axis runs down the image (the "head" at the top);
        # lying: across it.
        x, y = (col_im, col_re) if sitting else (col_re, col_im)
        ok = (x >= 0) & (x < SIZE) & (y >= 0) & (y < SIZE)
        np.add.at(hist, y[ok] * SIZE + x[ok], 1)


def render(hists, nebula, exposure, sitting):
    """Density to colour. The plane is symmetric about the real axis, so
    each histogram is added to its mirror image (twice the samples). Each
    channel runs from a black point (the faint haze of short orbits that
    fills the disk |z| < 2) to a high percentile, then is lifted with a
    power below 1 so the faint outer orbits show next to the dense core."""
    channels = []
    for hist in hists:
        h = hist.reshape(SIZE, SIZE).astype(np.float64)
        h = h + (h[:, ::-1] if sitting else h[::-1, :])
        low, top = np.percentile(h, 45), np.percentile(h, 99.95)
        v = np.clip((h - low) / max(top - low, 1.0), 0.0, None)
        channels.append(v**0.6 * exposure)
    if nebula:
        rgb = np.stack([channels[0], channels[1], channels[2]], axis=-1)
    else:
        v = channels[0]
        # One limit: a warm monochrome, white at the densest.
        rgb = np.stack([v, v * 0.82, v * 0.62], axis=-1)
    return (np.clip(rgb, 0.0, 1.0) * 255).astype(np.uint8)


def settings(lab):
    limit = int(lab.param("limit", 2000))
    nebula = str(lab.param("colouring", "")).startswith("Nebula")
    # Red: the full limit; green: a tenth of it; blue: a fortieth.
    limits = [limit, max(limit // 10, 10), max(limit // 40, 5)] if nebula else [limit]
    return {
        "limits": limits,
        "nebula": nebula,
        "trapped": str(lab.param("orbits", "")).startswith("Trapped"),
        "sitting": lab.param("orientation", "Sitting") == "Sitting",
        "samples": int(lab.param("samples", 40)) * 1_000_000,
        "exposure": float(lab.param("exposure", 1.0)),
    }


def main():
    lab = simlab.connect()
    rng = np.random.default_rng()
    current = None
    while lab.running:
        lab.poll()
        wanted = settings(lab)
        # Exposure only changes the picture, not the counts.
        key = {k: v for k, v in wanted.items() if k != "exposure"}
        if current != key:
            current = key
            hists = [np.zeros(SIZE * SIZE, np.uint32) for _ in wanted["limits"]]
            done = 0
            last_write = 0.0
            started = time.perf_counter()
            print(f"buddhabrot: limits {wanted['limits']}, {wanted['samples'] // 1_000_000}M samples", flush=True)
        if lab.paused or done >= wanted["samples"]:
            if time.perf_counter() - last_write > WRITE_EVERY and done > 0:
                lab.image(render(hists, wanted["nebula"], wanted["exposure"], wanted["sitting"]))
                last_write = time.perf_counter()
            time.sleep(0.1)
            continue

        # A batch of random c in the region.
        c = (rng.uniform(RE[0], RE[1], BATCH) + 1j * rng.uniform(IM[0], IM[1], BATCH)).astype(np.complex128)
        done += BATCH
        if not wanted["trapped"]:
            c = c[~in_main_bulbs(c)]
        steps = escape_steps(c, max(wanted["limits"]))
        for hist, limit in zip(hists, wanted["limits"]):
            if wanted["trapped"]:
                # Anti-Buddhabrot: orbits that stay, followed for the limit.
                pick = steps < 0
                accumulate(hist, c[pick], np.full(int(pick.sum()), limit, np.int64), wanted["sitting"])
            else:
                # Orbits that escape almost at once wander the whole region
                # and only add haze: keep those that take a little while.
                shortest = max(3, limit // 100)
                pick = (steps >= shortest) & (steps <= limit)
                accumulate(hist, c[pick], steps[pick].astype(np.int64), wanted["sitting"])

        now = time.perf_counter()
        if now - last_write > WRITE_EVERY or done >= wanted["samples"]:
            lab.image(render(hists, wanted["nebula"], wanted["exposure"], wanted["sitting"]))
            last_write = now
            if done >= wanted["samples"]:
                print(f"buddhabrot: done, {done // 1_000_000}M samples in {now - started:.0f} s", flush=True)


if __name__ == "__main__":
    main()
