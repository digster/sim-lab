# Camera and Lens Simulation

How a camera lens draws a picture: glasses on a bench with light going
through them; the perfect, weightless lens most renderers use; a real design
traced surface by surface, faults and all; and the flare of light that
bounces between its glasses.

## The problem

A pinhole makes a sharp picture and lets in almost no light. A lens lets in
a wide bundle of light from every point of the scene and brings each bundle
back together at one point of the film. That buys light and costs two
things:

- **Focus.** Only one distance comes together *on* the film. Anything nearer
  or further makes a small disc instead of a point: the shape of the opening,
  seen as **bokeh**.
- **Aberrations.** Faces ground as spheres do not bring a wide bundle exactly
  together, not off the axis, and not for all colours at once. The history of
  lens design is adding glasses that cancel each other's faults.

And every one of those glasses reflects a little, so more glasses mean more
stray light: **flare**.

## The algorithms

| Algorithm | The lens is | Shows | Does not |
|-----------|-------------|-------|----------|
| [Lens Bench](lens-bench/README.md) | A list of surfaces you can change | Rays, spots of a point of light, why they blur | A picture |
| [Thin Lens](thin-lens/README.md) | A disc that bends every ray perfectly | Depth of field, bokeh in the iris's shape | Any fault |
| [Real Lens](real-lens/README.md) | A published design, traced through every face | Cat's-eye bokeh, dark corners, distortion, colour fringes, soft edges | Reflections, diffraction |
| [Lens Flare](flare/README.md) | The same designs, with two reflections | Ghosts, coatings, the star round a light | The picture's own blur |

They share six lenses ([`shared/lens.ts`](shared/lens.ts), and the same
numbers for the shader in [`shared/lenses.glsl`](shared/lenses.glsl); a test
compares them). How well each draws a point of light at f/5.6, as the RMS
size of its spot over red, yellow and blue, measured by the bench's tracer:

| Lens | Focal length | Glasses | Middle | 10° off | 18° off |
|------|--------------|---------|--------|---------|---------|
| Single lens | 50.6 mm | 1 | 27 µm | 198 µm | 660 µm |
| Achromat | 50.6 mm | 2 | 2.7 µm | 143 µm | 503 µm |
| Triplet (1893) | 50.0 mm | 3 | 4.5 µm | 9.3 µm | 17 µm |
| Double Gauss | 50.4 mm | 6 | 2.1 µm | 3.6 µm | 4.5 µm |
| Wide angle | 22.0 mm | 6 | 2.5 µm | 5.5 µm | 11 µm |
| Fisheye | 10.0 mm | 6 | 5.1 µm | 5.2 µm | 5.6 µm |

A pixel of a full-frame camera is about 6 µm across.

## What to look for

- **Compare Thin Lens with Real Lens** at the same settings (both open on
  50 mm f/2, focused at 0.82 m; link the cameras). The scene lines up to the
  pixel. The discs behind it do not: round everywhere in one, squeezed to
  cat's eyes towards the corners in the other, where the lens's rims cut into
  the bundle.
- **One glass, then two, then three.** On the bench, the second glass cures
  the colours in the middle and hardly helps the edge; the third cures the
  edge.
- **Stopping down** hides every fault but costs light: Real Lens at f/2 and
  f/11, with the single lens.

## Further reading

- Craig Kolb, Don Mitchell and Pat Hanrahan, "A Realistic Camera Model for
  Computer Graphics", SIGGRAPH (1995).
- Matt Pharr, Wenzel Jakob and Greg Humphreys, *Physically Based Rendering*,
  chapter on camera models: <https://pbr-book.org>.
- Warren Smith, *Modern Lens Design* (2nd ed., 2004).
- Rudolf Kingslake, *A History of the Photographic Lens* (1989).
- Matthias Hullin, Elmar Eisemann, Hans-Peter Seidel and Sungkil Lee,
  "Physically-Based Real-Time Lens Flare Rendering", SIGGRAPH (2011).
