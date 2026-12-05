# Frost and Ice

Water freezing into fractal shapes, and ice as a material. Frost creeping
up a window, a dendrite growing into undercooled water, snowflakes grown
from vapour on a hexagonal grid, and a block of ice with bubbles and
cracks inside.

## The problem

A crystal growing from water or vapour should, left alone, be a simple
shape: a hexagonal prism, for ice. Snowflakes and frost are anything but,
and the reason is an instability. Growth needs something to arrive at the
surface (water molecules diffusing through the air; or, for ice growing in
water, latent heat diffusing away from it). A bump on the surface sticks
out into the supply and gets more of it than the hollows beside it, so it
grows faster and sticks out further: the **Mullins-Sekerka instability**.
Tips run ahead and split; the crystal's own symmetry (six-fold for ice)
picks the directions they run in. The details depend sensitively on
temperature and humidity, which is why no two snowflakes are alike and
why the Nakaya diagram (shape against temperature and humidity) has
plates, stars, needles and columns all within a few degrees.

Three algorithms here model that growth at different levels of physics;
the fourth renders ice itself.

## The algorithms

| Algorithm | Model | Language | Shows |
|-----------|-------|----------|-------|
| [Frost (Aggregation)](frost-dla/README.md) | Diffusion-limited aggregation: random walkers freeze on contact | TypeScript sketch | Fern-like frost, tip screening |
| [Phase-Field Dendrite](phase-field/README.md) | Kobayashi's phase-field model: phase and temperature fields, anisotropic | GLSL (buffers) | A dendrite with side branches; latent heat |
| [Snowflake Automaton](snowflake-automaton/README.md) | Reiter's hexagonal cellular automaton for vapour growth | GLSL (buffers) | Ferns, stars and sectored snowflakes from three numbers |
| [Ice Block](ice-block/README.md) | Path tracing through ice with bubbles and cracks | GLSL (buffers) | Ice as a material: bubbles, cracks, faint blue |

## What to look for

- **Tips win.** In Frost, the tallest fronds grow fastest and shade the
  ones below; in the dendrite and the snowflakes, the main arms outrun
  everything else.
- **Symmetry from the lattice.** The Phase-Field Dendrite's *Symmetry*
  switches between six arms and four; the automaton's six arms come from
  its hexagonal grid; the aggregation, on a square grid with no preferred
  direction, makes ferns that point every way.
- **Conditions choose the shape.** Snowflake Automaton's presets go from
  a fern dendrite (low humidity, β = 0.4) to broad arms (β = 0.6), as
  real snowflakes change with the air they grow in.
- **Clear and cloudy ice.** Ice Block's *Clear ice* versus *Cloudy freezer
  ice*: bubbles are what make a freezer's ice cubes white in the middle.

## Further reading

- Kenneth G. Libbrecht, "The physics of snow crystals", Reports on Progress
  in Physics (2005), and [snowcrystals.com](http://www.snowcrystals.com).
- Thomas A. Witten and Leonard M. Sander, "Diffusion-Limited Aggregation, a
  Kinetic Critical Phenomenon", Physical Review Letters (1981).
- Ryo Kobayashi, "Modeling and numerical simulations of dendritic crystal
  growth", Physica D (1993).
- Clifford A. Reiter, "A local cellular model for snow crystal growth",
  Chaos, Solitons & Fractals (2005).
