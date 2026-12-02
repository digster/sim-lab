# Gray-Scott Reaction-Diffusion

Two chemicals, U and V, spread across a surface and react. The same two
equations grow coral, cells that divide, worms or mazes, depending only on
two rates. Runs on the GPU as a stateful shader; click and drag to add V.

## The idea

```
∂U/∂t = Du ∇²U − U·V² + F·(1 − U)
∂V/∂t = Dv ∇²V + U·V² − (F + k)·V
```

- **Reaction** `U·V²`: one U and two V make three V. V is autocatalytic:
  the more there is, the faster it grows, as long as U lasts.
- **Feed** `F·(1 − U)`: U is replenished from outside, at rate F.
- **Kill** `(F + k)·V`: V is removed, a little faster than it is fed.
- **Diffusion** `D∇²`: each chemical spreads to its neighbours. U spreads
  twice as fast as V (`Du = 1`, `Dv = 0.5`).

That difference in speed is Turing's mechanism: where V grows it uses up U
locally, and U, which diffuses quickly, cannot keep up nearby, so V
patches end up separated by depleted zones. Pearson (1993) mapped which
(F, k) give which kind of pattern; the presets are classic points of that
map.

## How it works

- [`reaction.frag`](reaction.frag) is the buffer pass (the buffer `chem`:
  U in red, V in green, 32-bit floats, half the pane's size, wrapping at
  the edges, so the simulation lives on a torus). On the first step
  (`iStep == 0`) it sets U = 1 everywhere with some patches of V
  (*Starting pattern*). Then each run is one explicit Euler step with
  `dt = 1` and a nine-point Laplacian (−1 at the centre, 0.2 to each side,
  0.05 to each corner, Karl Sims's weights). The pointer sets a disc to a
  reacting mix.
- The manifest's `steps = "speed"` runs it *Steps per frame* times per
  displayed frame; `reset_on = ["seed"]` starts over only when the
  starting pattern changes, so F and k can be changed while it runs.
- [`image.frag`](image.frag) reads V with hand-written bilinear
  interpolation (32-bit float buffers are read texel by texel) and shows
  it embossed, raw or as ink.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Feed rate F | How fast U is supplied |
| Kill rate k | How fast V is removed |
| Steps per frame | Simulation speed (0 holds it) |
| Look | Embossed height field, raw V, or ink on paper |
| Starting pattern | Random patches, one square, noise everywhere (restarts) |
| Colour | Tint of the embossed look |

## What to look for

- **Mitosis**: spots grow, elongate and split in two, until they fill the
  space, like dividing cells.
- **Coral** and **Worms**: branching growth fronts that fill the plane
  with stripes.
- **Changing F or k while it runs**: patterns morph into their new form
  without starting over; some changes kill everything (V cannot sustain
  itself) and the surface returns to plain U.
- **One square**: watch the symmetry of the start survive for a while,
  then break.

## Limits

- Explicit Euler with `dt = 1` is near its stability limit; larger time
  steps or diffusion rates blow up.
- The patterns depend on the grid's resolution (the buffer is half the
  pane): the Laplacian is in texels, so patterns have a size in texels.

## References

- Peter Gray and Stephen K. Scott, "Autocatalytic reactions in the
  isothermal, continuous stirred tank reactor", *Chemical Engineering
  Science* (1983).
- John E. Pearson, "Complex Patterns in a Simple System", *Science* (1993).
- Robert Munafo, [Xmorphia](http://www.mrob.com/pub/comp/xmorphia/): the (F, k) map, pattern by pattern.
- Karl Sims, [Reaction-Diffusion Tutorial](https://www.karlsims.com/rd.html).
