# Procedural Drops

Rain on a window with no memory at all: every frame works the water out
again from the time and a hash of position. This is how rain-on-glass
effects in games and demos usually work, because it costs a few texture
reads and no state.

## The idea

Split the pane into cells and give each cell a random number from a hash
of its position. That number decides everything about the cell's drop: its
size, its column, its speed, its timing. A drop's position is then a
function of time alone, so any frame can be drawn without the ones before.

- **Sliding drops.** In tall cells (three times higher than wide) a drop
  slides from top to bottom, again and again. Its height follows a
  **stick-slip** curve, `y(t) = t − sin(2πkt)/(2πk)`: a ramp with `k`
  pauses, never going back up (its slope, `1 − cos(2πkt)`, is never
  negative). It wiggles sideways along its way, and is a little longer
  than wide.
- **Trails.** Above each sliding drop, along the path it took, sit tiny
  droplets every so often, smaller further up, and a band of wet glass
  that has no fog.
- **Still droplets.** A fine grid of small droplets that appear (rain
  landing) and vanish when a trail passes over them.

Each drop is a **paraboloid lens**, height `h = r(1 − d²/r²)`. The surface
slope comes from finite differences (the height one pixel to the right and
one pixel up); [`../shared/window.glsl`](../shared/window.glsl) bends the
view of the street by it and shades the edges.

## How it works

All in [`drops.frag`](drops.frag):

- `stickSlip` and `lens` as above.
- `slidingLayer`: one layer of sliding drops with their trails; two
  layers at different scales are combined.
- `stillDroplets`: the fine grid, hidden by wet trails.
- `water` takes the tallest of all layers; `main` samples it three times
  for the slope and calls `window`.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Rain | The share of cells that hold a drop |
| Speed | How fast drops slide and droplets come and go |
| Refraction | How strongly drops bend the view; 0 makes them invisible |
| Fog, Fog blur | How milky the dry glass is, and how blurred the street through it |
| Show | The window, the water height, or the surface slope (red and green: left-right and up-down) |

## What to look for

- **Upside-down lights.** Look into a large drop over a street lamp.
- **Stick-slip.** Sliding drops pause three times on their way down.
- **The giveaway.** Drops never merge and never speed up: a sliding drop
  passes droplets without growing (they vanish under its trail), and every
  drop's path repeats. Compare with
  [Simulated Drops](../simulated-drops/README.md).
- *Show: Water height* shows the cells: each column of sliding drops keeps
  to its own lane.

## Limits

- No state: no merging, no real trails, nothing responds to input.
- Each drop is drawn only inside its own cell, so its path is kept clear
  of the cell's edges: drops never cross cell borders, and the columns are
  regular. Two layers at different scales hide the grid.

## References

- Inigo Quilez, [hash functions and cell noise](https://iquilezles.org/articles/): the cell-and-hash idea behind it.
- Pierre Rousseau, Vincent Jolivet and Djamchid Ghazanfarpour, "Realistic
  real-time rain rendering", Computers & Graphics (2006).
