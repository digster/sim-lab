# Hair

Marschner's model of light in a hair fibre: a white highlight, a coloured
one shifted along the hair, and light passing through.

## The idea

A hair is a thin cylinder of keratin (index about 1.55), pigmented inside by
melanin, with overlapping cuticle scales tilted a few degrees towards the
tip. Marschner et al. (2003) measured real hair and followed light round a
fibre, finding three main paths out, each leaving in a cone around the
fibre at a slightly different angle:

- **R**: reflected off the surface. Uncoloured, and shifted towards the root
  by twice the scale tilt.
- **TT**: refracted in, through the fibre, out of the far side. Coloured by
  the pigment and forward-scattered: it lights hair from behind.
- **TRT**: in, reflected off the inside of the far wall, back out. Coloured,
  and shifted towards the tip, so it appears as a second, coloured
  highlight below the white one: the two highlights of real hair.

Each lobe `p` is a longitudinal Gaussian `M_p(θh − α_p)` with width `β_p`
(`θh` is the mean of the light's and the view's angles to the fibre) times
an azimuthal factor `N_p(φ)` round the fibre, over `cos² θd`. Kajiya and
Kay's older model (1989) has one white highlight and a diffuse term: hair
renders with it look like plastic ribbons.

## How it works

All in [`hair.frag`](hair.frag), on a ball whose hair is combed down from
the crown with a gentle swirl (`hairTangent`):

- Strands: two scales of noise across the flow (in longitude, stretched
  along the hair), giving each clump its own tilt and shade, with dark gaps
  between clumps.
- For each light: the angles to the fibre, the azimuth round it, Fresnel at
  the surface, and the three lobes with shifts `−2α`, `α` and `4α` and
  widths `β`, `β/2` and `2β`; TT and TRT tinted by the pigment (TRT twice,
  for its longer path). The simple azimuthal forms are those common in
  real-time renderers, not Marschner's full ones.
- A soft pigmented glow stands in for light scattered many times between
  hairs.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Pigment | The hair's colour |
| Scale tilt | How far the cuticle tilt shifts the lobes (about 3° in human hair) |
| Roughness | Width of the lobes |
| Model | Marschner or Kajiya-Kay |
| Show (Marschner) | All lobes, or R, TT or TRT alone |

## What to look for

- **Two highlights.** *Show: R* and *Show: TRT*: they sit at different
  heights on the ball. Raise the scale tilt and they separate.
- **Blonde** shows the coloured highlight most: light pigment lets light
  through.
- **Kajiya-Kay.** One white highlight in the same place whatever the
  colour: the ball looks lacquered.

## Limits

- The hair lies on a sphere: no individual strands sticking out, no
  silhouettes of hair.
- Simplified azimuthal terms; no eccentricity (real hair is elliptical);
  multiple scattering approximated by a glow.

## References

- Stephen R. Marschner, Henrik Wann Jensen, Mike Cammarano, Steve Worley
  and Pat Hanrahan, "Light Scattering from Human Hair Fibers", SIGGRAPH
  (2003).
- Eugene d'Eon, Guillaume François, Martin Hill, Joe Letteri and
  Jean-Marie Aubry, "An Energy-Conserving Hair Reflectance Model", EGSR
  (2011).
- Brian Karis, "Physically Based Hair Shading in Unreal", SIGGRAPH course
  (2016).
