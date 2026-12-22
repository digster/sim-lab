# Breakable Bonds

The panel is a pack of rigid cells glued along their shared edges. Each bond
carries force and bending; past its strength it snaps, and its load falls on
its neighbours.

## The idea

Rock and concrete are grains stuck together, and they fail when the glue
does. The **bonded-particle model** (Potyondy and Cundall, 2004) takes that
literally: rigid particles, joined by bonds that behave as short elastic
beams. Nothing in it says "crack". A bond breaks because of the load it
carries, the next one then carries more, and a line of broken bonds is a
crack, going wherever the load sends it.

## How it works

For each bond ([`model.ts`](model.ts), `pullBonds`), with `A` its area, `b`
the shared edge's length, `T` the thickness and `L` the distance between the
cells' centres:

- The two sides of the edge started together. The gap between them now,
  split along the edge's normal and across it, gives a pull `F_n = (E A / L)
  δ_n` and a shear `F_s = (0.4 E A / L) δ_s`.
- The small rotation of one cell against the other gives a moment about the
  edge (the panel folding), one in the panel's plane (the edge opening like
  a book), and a twist.
- The largest stress is that of a beam in tension and bending:
  `σ = F_n / A + |M_t| (T/2) / I_t + |M_z| (b/2) / I_z`.
- `σ` or the shear past the strength: the bond is gone for good.

Wood's bonds are stiffer and six times stretchier across an edge that faces
along the grain than across one that faces sideways. The step is explicit
(semi-implicit Euler), 0.35 of the fastest cell's time constant. A test
stretches the panel and finds 0.85 of the material's stiffness, which is
what a random pack of such springs should have (2 (3/8 + 0.4/8) E).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Panel, Ball speed, Ball mass, Held, Slow motion | As in the other algorithms |
| Cells | How many: cracks can only run between them |
| Strength | Times the material's own |
| Colour by | The material, or the stress in each cell's worst bond (red: about to go) |

## What to look for

- **Folding cracks the far side.** The panel bends under the ball, so bonds
  round the hit go in bending, not in pull.
- **The edge of breaking.** Glass at *Strength* 1 loses about 480 of its 719
  bonds; at 1.3 it loses about 120 and the ball punches a neat hole. When
  one broken bond is enough to overload the next, everything goes.
- **Fewer cells, tougher panel.** Set *Cells* to 60: the same material
  breaks less, because each bond is longer and a crack has fewer ways to
  go. Real glass does not know how many cells it has.

## Limits

- Cracks follow the cells' edges and nothing smaller than a cell comes off.
- The bonds' stiffness and strength are not the material's exactly; they
  depend on how the cells are packed.
- A bond breaks all at once. Real concrete softens as its crack opens.

## References

- David Potyondy and Peter Cundall, "A bonded-particle model for rock"
  (2004).
- NVIDIA, *Blast SDK*: a stress solver over a graph of chunks, the same idea
  made cheap enough for games.
