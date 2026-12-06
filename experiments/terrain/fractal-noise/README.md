# Fractal Noise

Mountains from a formula: noise added up at many scales, lifting a 3D mesh.
No simulation, no erosion; the starting point for everything else in this
experiment.

## The idea

A single layer of smooth noise gives gentle hills all of one size. Real
land has bumps on bumps on bumps, roughly self-similar across scales, so
**fractional Brownian motion** (fBm) adds layers ("octaves"): each one's
frequency is `lacunarity` times the last (about 2) and its amplitude `gain`
times the last (about ½):

    h(p) = Σ_i gainⁱ · noise(lacunarityⁱ · p)

The kind of noise and how the octaves combine change the character of the
land a great deal ([`noise.glsl`](noise.glsl), `terrainHeight`):

- **Value noise**: random heights at the points of a grid, smoothly
  interpolated (`valueNoise` in [`../shared/land.glsl`](../shared/land.glsl)).
  Every grid point is a little peak or pit, so the hills look blobby.
- **Gradient noise** (Perlin's idea): random *slopes* at the grid points
  instead, with the height zero there (`gradientNoise`). Smoother and less
  tied to the grid. Both use the quintic fade `6t⁵ − 15t⁴ + 10t³` from
  Perlin's 2002 improvement, so the slope is continuous across cells.
- **Ridged multifractal** (Musgrave): each octave is `(1 − |noise|)²`, which
  turns every zero crossing into a sharp crest, and is weighted by the
  octave before it, so fine detail gathers on the ridges and the valleys
  stay smooth: alpine ranges.
- **Domain warping** (Quilez): fBm read not at `p` but at `p + 3 q(p)`, where
  `q` is two more, smoother fBms. The land is folded and swirled, which
  looks like flow and deposition but is neither.

Each kind is scaled so its heights cover about the same range, then put on
a gentle dome so the range sits in the middle of the 20-unit square. The
vertex shader ([`terrain.vert`](terrain.vert)) lifts each of the mesh's
400×400 vertices to `terrainHeight`; the fragment shader
([`terrain.frag`](terrain.frag)) works out the normal from the height
function itself at twice the mesh's resolution, so bumps smaller than the
mesh still catch the light.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Noise | Value, gradient, ridged multifractal, domain warped |
| Octaves | How many scales of detail (1 to 10). One octave is plain noise |
| Lacunarity | How much finer each octave is than the last |
| Gain | How much weaker each octave is. At 0.5 with lacunarity 2, every octave adds as much *slope* as the first, so fine bumps dominate the shading; lower gains leave the big shapes in charge |
| Scale | How many large features fit across the square |
| Height | Vertical scale (world units; the square is 20 across) |

Colours follow height and slope (grass, dirt, bare rock on steep slopes,
snow high up where it can lie) and are shared with the erosion algorithms.

## What to look for

- **One octave, then more.** Set Octaves to 1 and add them back one by one:
  the first sets the hills, the rest add roughness at finer scales.
- **Value against gradient noise** at a few octaves (*Rolling hills*, then
  switch Noise): the value-noise hills are rounder, blobbier lumps; the
  gradient-noise ones run into each other more smoothly.
- **Ridges.** *Alps (ridged)* has crests sharp enough to walk along, and
  smooth valleys between them.
- **Warping.** *Badlands (warped)* at Scale 2.5 swirls a whole massif into
  curving ridges.
- **What is missing.** Follow any valley downhill: it ends in a pit instead
  of joining another. Compare with Hydraulic Erosion.

## Limits

- The same statistics everywhere: no rivers, no drainage, no deposits.
- Heights are a function of position only, so no overhangs or caves.
- A mesh vertex every 0.05 units: detail finer than that only shades.

## References

- Ken Perlin, "An Image Synthesizer", SIGGRAPH (1985), and "Improving
  Noise", SIGGRAPH (2002).
- F. Kenton Musgrave, chapters on fractal terrain in David S. Ebert et al.,
  *Texturing and Modeling: A Procedural Approach* (3rd ed., 2003).
- Benoît B. Mandelbrot and John W. Van Ness, "Fractional Brownian Motions,
  Fractional Noises and Applications", SIAM Review (1968).
- Inigo Quilez, "Domain Warping", iquilezles.org (2002).
