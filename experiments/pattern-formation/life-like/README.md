# Life-like Cellular Automata

A grid of cells, each alive or dead. At every generation each cell counts
its eight live neighbours and lives or dies by two short lists: the counts
at which a dead cell is **born**, and those at which a live one
**survives**. Conway's Game of Life is B3/S23. Click and drag to draw.

## The idea

The family is named by its rule, `B<birth counts>/S<survival counts>`:

| Rule | Behaviour |
|------|-----------|
| Life, B3/S23 | On the edge of chaos: gliders, oscillators, still lifes, and long transients |
| HighLife, B36/S23 | Like Life, plus a small replicator |
| Day & Night, B3678/S34678 | Symmetric: live and dead regions behave the same |
| Seeds, B2/S | Nothing survives; every live cell dies, and growth explodes |
| Maze, B3/S12345 | Grows corridors and walls |
| Coral, B3/S45678 | Slow, crystalline growth |
| Anneal, B4678/S35678 | Majority voting: blobs smooth out like cooling metal |
| Diamoeba, B35678/S5678 | Large diamond-shaped amoebas |

All cells update at once from the previous generation, so the state must
be read from one copy and written to another: a stateful shader's buffer
does exactly that.

## How it works

Everything is in [`life.wgsl`](life.wgsl).

- `fs_cells` is the buffer pass (the buffer `cells`, a quarter of the
  pane's size, wrapping at the edges). On the first step it fills the grid
  at random at the *Starting density*. Each run counts the neighbours
  (`cell`, wrapping), looks up the rule as two bit masks (bit `n` set
  means `n` neighbours) and writes alive or dead, the cell's age while
  alive, and a trail that fades after it dies. Drawing with the pointer
  sets cells alive.
- *Generations per frame* is the manifest's `steps`; *Frames per
  generation* slows it down by passing over frames (`frame.time.z`).
- `fs_main` samples the buffer and colours it: newborn cells pale gold,
  old ones teal, dead ones fading purple; a faint grid shows when cells
  are big enough.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Rule | The birth and survival lists |
| Generations per frame | Speed (0 holds it) |
| Frames per generation | Slow motion |
| Starting density | Fraction of cells alive at the start (restarts) |
| Trails | Show where cells died |

## What to look for

- **Life**: after the first chaos, still lifes (blocks, beehives),
  blinkers, and gliders that travel diagonally until they hit something.
- **Changing the rule mid-run**: the same pattern becomes something else.
  Switch from Life to Anneal and the debris melts into blobs.
- **Maze** from a sparse start: corridors grow from each seed until they
  meet.
- **Seeds**: draw a few cells and watch the explosion.

## Limits

- The grid wraps (a torus), so gliders come back around; an infinite plane
  needs other data structures (HashLife).
- Resizing the pane starts over (the buffer follows the pane's size).

## References

- Martin Gardner, "Mathematical Games: The fantastic combinations of John
  Conway's new solitaire game 'life'", *Scientific American* (1970).
- [LifeWiki](https://conwaylife.com/wiki/): patterns and Life-like rules.
- Stephen Wolfram, *A New Kind of Science* (2002), chapter 5.
