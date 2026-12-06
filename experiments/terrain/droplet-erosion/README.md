# Droplet Erosion

Hydraulic erosion one raindrop at a time: each drop rolls downhill, picks
up soil while it speeds down and drops it where it slows, then dries up.
A few hundred thousand of them carve gullies into the same mountain range
the shader algorithms start from. Python and NumPy, shown from above as a
shaded relief map.

## The idea

Hydraulic Erosion simulates water as a sheet on the whole grid. Beyer
(2015) instead follows **particles**: drops of water that each carry a
little water, some sediment, a speed and a direction. A drop knows only the
ground under it, so it costs nothing where it is not, and it remembers
where it was going (inertia), so it can carve curving gullies a grid of
pipes would not. Sebastian Lague's 2019 video made the method well known in
games.

Each step of a drop ([`main.py`](main.py), `run_batch`):

1. Read the height and slope under it, interpolated between the four grid
   points around it (`sample`).
2. Turn downhill, keeping a share `inertia` of the old direction, and move
   one cell.
3. The **capacity**: `max(drop in height × speed × water × capacity, 0.01)`.
   A drop that is going fast and steeply downhill with plenty of water can
   carry a lot.
4. Carrying more than that, or having gone uphill (into a pit)? **Deposit**
   on the four grid points around where it was: the excess times
   `deposition`, or, uphill, enough to fill the pit up to its level.
   Otherwise **erode**: `erosion × (capacity − carried)`, but never more
   than the drop in height ahead (it must not dig below where it is going)
   and never below height 0 (sea level, the base level rivers cut down to),
   taken from a disc of cells around it (`radius`) so it cannot dig a
   one-cell hole.
5. Speed up going down and slow going up (`v² ← v² − Δh · gravity`), and
   lose a share `evaporation` of the water.

A drop dies after 30 steps, when it stops, or when it leaves the map; what
it still carries is dropped where it dies, so soil is lost only off the
edges.

**Thousands at once.** NumPy is fast on arrays and slow on loops, so a
batch of drops moves in lockstep, one array entry per drop, and their
erosion and deposition are summed with `bincount`. Lockstep has a trap: if
twenty drops stand on the same cell in the same step, each sees the same
drop in height and together they dig twenty times it, making a pit that
draws in more drops. Run one after another, each would see the ground the
last one left. So drops sharing a cell in a step share one drop's worth of
digging and pit-filling (`share`). The edges needed a fix of their own: a
drop that leaves the map has nowhere to stand, so without the sea-level
floor the edges cut down for ever and the trench ate its way inwards.

The map (256×256, 20 units across) starts as `startingHeight` from
[`../shared/land.glsl`](../shared/land.glsl), ported in [`land.py`](land.py).
Each frame is drawn from above at 3 pixels per cell: slopes from the grid,
interpolated to each pixel (interpolating heights instead would put a
crease at every cell's edge), lit by the shaders' sun and sky and coloured
by the same rules as the 3D algorithms (`render`).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Inertia | How much of its direction a drop keeps (0: straight downhill; high: wide, lazy curves) |
| Carrying capacity | How much sediment a drop can hold. Higher digs deeper gullies |
| Erosion rate, Deposition rate | How quickly drops pick up and drop soil |
| Evaporation | Water lost per step: high, and drops die before they reach the valleys |
| Erosion radius | The disc a drop takes soil from: small cuts narrow gullies, large ones broad valleys |
| Drops | How many fall in all (thousands); then the map stays as it is |
| Drops per frame | Batch size: speed against how often the map is redrawn |
| Show | Shaded relief, erosion and deposition, or droplet paths |
| Contour lines | A thin line every 0.25 units of height |

## What to look for

- **Gullies on the flanks.** Within a few seconds, radial gullies cut down
  the sides of the high peaks, and the basins between them fill with flat
  plains of sediment.
- **Where the soil went.** *Show: Erosion and deposition*: red where the
  ground was lowered (slopes, gullies), blue where it was raised (basins).
  When the drops are spent the console reports the totals: with the
  defaults (150,000 drops), about 67 cubic units eroded, 27 laid down and
  40 carried off the edges (the first two differ by the third).
- **Droplet paths.** Recent drops' tracks, weighted by speed: the routes
  they gather into across the slopes and plains.
- **Rain on a spot.** Press and hold: drops fall only around the pointer
  and carve that slope.
- **Compare with Hydraulic Erosion**, which starts from the same land: the
  sheet of water fills every hollow with a lake; the drops fill them with
  sediment instead, and cut sharper gullies.

## Limits

- Drops do not interact: no streams, no lakes, no water level. A basin
  fills with sediment, never with water.
- Lockstep batches only approximate drops falling one at a time.
- Thirty steps is short: most drops dry up or stop before they reach the
  sea, so long rivers do not form.
- Python speed: about 50,000 drops a second here, so a few seconds per
  map.

## References

- Hans Theobald Beyer, "Implementation of a Method for Hydraulic Erosion",
  bachelor's thesis, Technische Universität München (2015).
- Sebastian Lague, "Coding Adventure: Hydraulic Erosion" (video and code,
  2019).
- Xing Mei, Philippe Decaudin and Bao-Gang Hu, "Fast Hydraulic Erosion
  Simulation and Visualization on GPU", Pacific Graphics (2007), for the
  grid method it is compared with.
