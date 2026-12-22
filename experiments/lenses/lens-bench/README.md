# Lens Bench

Build a camera lens from single glasses and watch light go through it.

## The idea

A lens is a row of spherical faces. At each one a ray bends by **Snell's
law**, `n₁ sin θ₁ = n₂ sin θ₂`, and nothing else happens to it, so a design can
be judged by tracing rays: send a bundle in from one direction, and see how
small a spot it makes on the film. That is how every lens is still designed.

The opticians' way of writing a lens down is one line a face: its radius,
the distance to the next, the glass behind it, and its width. The lists here
are published designs ([`../shared/lens.ts`](../shared/lens.ts)).

## How it works

- **Exact rays** (`trace`): meet the sphere, check the rim and the iris,
  bend, go on. Three-dimensional, so rays that miss the page count too.
- **Gentle rays** (`ideal`): with small angles `sin θ = θ`, a lens is a chain
  of 2 × 2 matrices. They give the focal length, the focus and where the iris
  *seems* to be from the front (the entrance pupil), which is where bundles
  are aimed.
- **Colour** (`index`): a glass bends blue more than red. Two numbers
  describe it, the index for yellow and the **Abbe number**, high for crown
  glass and low for flint; Cauchy's law fills in the rest.
- **Focus** (`sharpest`): the film goes where the middle spot is smallest, a
  little nearer than the ideal focus if the lens has spherical aberration.

[`bench.ts`](bench.ts) holds the lens as something to change: glasses slide
between their neighbours, faces bend no further than their width allows.

## On screen

- **Rays** from the middle of the picture (blue), part-way out (green) and
  its edge (orange), or by colour.
- **Spots**: what one point of light looks like on film at those three
  places, in red, green and blue, with its RMS size.
- **Focus, by height in the lens**: where rays through each ring of the lens
  cross the axis. A flat line is a perfect lens. A slope is **spherical
  aberration**; a gap between the colours is **chromatic aberration**.

## Parameters and controls

| | |
|---|---|
| Start from | One of six lenses |
| f-number | The iris: focal length over the opening's width |
| Edge of the picture | How far off the axis the outer bundle comes from |
| Colour the rays by | Their direction, or their colour |
| Drag a glass or the film | Slides it; dragging the film focuses by hand (F for automatic) |
| Scroll, or ↑ ↓, on a face | Bends it |
| A, D | Adds a converging or diverging glass behind the picked one |
| X, G, R | Removes the picked glass, changes its glass, starts again |

## What to look for

- **One glass, wide open**: a spot 120 µm across even in the middle, and the
  three colours focus 0.8 mm apart. *Stopped down* to f/11 it falls to
  12 µm: only the middle of the glass is used.
- **Two glasses cure the colours**: a weak flint undoes the crown's colour
  spread without undoing its power. The middle falls to 5 µm at f/2.8. The
  edge stays bad: the comet shape is **coma**.
- **The triplet** adds a strong diverging glass where the bundle is narrow.
  It takes back little power there but flattens the field. Slide it 1 mm and
  watch the edge spot explode: spacing matters as much as shape.
- **Fisheye**: the picture's edge is squeezed by 17% at 40°. It has to be: a
  flat film cannot hold 180° without.

## Limits

- Rays only: no diffraction, which sets the real limit when stopped down (a
  spot of about 15 µm at f/22).
- Six ordinary glasses, spherical faces, light from far away.

## References

- Warren Smith, *Modern Lens Design* (2004); *Modern Optical Engineering*.
- H. Dennis Taylor's triplet, British patent 22,607 (1893).
- Craig Kolb et al., "A Realistic Camera Model for Computer Graphics" (1995).
