# Glass

How to draw something clear. One glass object on a checked floor in a dim
studio ringed with strip lights, rendered four ways: the one-bounce
shortcut most games use, light traced properly through both surfaces, the
same with every wavelength bent by its own amount, and a rough, frosted
surface.

## The problem

Glass has almost no colour of its own: what you see is the scene around it,
bent and reflected. Three things happen where light meets it:

- **Reflection.** A little light bounces off the surface: about 4% head on
  for glass, rising to all of it at grazing angles. How much is given by
  **Fresnel's equations**, which depend on the angle and on the **index of
  refraction** `n` (1.0 for air, 1.33 water, 1.5 window glass, 2.42
  diamond).
- **Refraction.** The rest goes in, bent towards the normal by **Snell's
  law**, `n₁ sin θ₁ = n₂ sin θ₂`, and bent away again where it leaves. Inside,
  light meeting the surface at more than the **critical angle**
  (`sin θc = 1/n`, 41.8° for n = 1.5) cannot leave at all: **total internal
  reflection**, which makes edges and gems sparkle.
- **Absorption.** Coloured glass takes out a share of each colour per unit
  of distance (**Beer-Lambert**), so thick parts look darker and deeper in
  colour than thin ones.

Doing all of that exactly needs the path of light through the object: in,
across, and out (or round and round). Real-time renderers usually cannot
afford that, and cut corners.

## The algorithms

All four share [`shared/scene.glsl`](shared/scene.glsl): the shapes (as
signed distance fields, traced from outside and from inside), the floor,
the studio, the Fresnel equations and Beer-Lambert absorption. Each
algorithm's own file only decides what happens where a ray meets the glass.

| Algorithm | How | Good at | Weak at |
|-----------|-----|---------|---------|
| [One-Bounce Refraction](one-bounce/README.md) | Bend once at the front, look the scene up along the bent ray (or offset the picture behind) | Cheap; fine for thin or flat glass | No back surface: no second bend, no total internal reflection, guessed thickness |
| [Ray-Traced Glass](ray-traced/README.md) | Trace in, across and out, every internal bounce, exact Fresnel | Correct shapes, inversions, trapped light | One index for all colours; costs a trace per bounce |
| [Dispersion](dispersion/README.md) | Ray-traced glass, once per wavelength, averaged over many frames | Rainbow fringes, prisms, gem fire | Needs many samples to converge |
| [Frosted Glass](frosted/README.md) | Random rough facets (microfacet refraction), averaged over many frames | Sand-blasted, etched and milky glass | Noisy for a while; slow at high roughness |

## What to look for

- **The picture turns over.** In Ray-Traced Glass the floor seen through the
  sphere is upside down and shrunk, as through a real glass ball: light
  bends twice, crossing over inside. One-Bounce bends only once, so its
  floor stays upright, stretched instead. Compare the two with linked
  cameras (**Compare with…**).
- **Thickness.** Pick *Green bottle* in both: ray-traced glass is dark green
  through the middle and pale at the edges, where the path is short;
  one-bounce is the same green everywhere, because it never knows the
  distance.
- **Trapped light.** Ray-Traced Glass with *Show: Light trapped inside* and
  the Prism: bright where light keeps reflecting inside. The sphere stays
  black: inside a sphere light always meets the surface at the angle it
  entered at, which is below the critical angle, so a sphere can never trap
  it.
- **Spectra.** Dispersion on the Prism: the checks seen through it have
  rainbow edges, and blue is bent further than red. *Crown glass (as it
  is)* shows how little window glass actually splits light.
- **Blur grows with roughness.** Frosted Glass from *Clear (roughness 0)* to
  *Milky*: the floor behind smears, then disappears into a glow.

## Further reading

- Matt Pharr, Wenzel Jakob and Greg Humphreys, [*Physically Based Rendering*](https://pbr-book.org/) (4th ed.), chapter 9 (specular and rough dielectrics).
- Eugene Hecht, *Optics* (5th ed.), chapter 4: Fresnel's equations and total internal reflection.
- Bruce Walter, Stephen R. Marschner, Hongsong Li and Kenneth E. Torrance, "Microfacet Models for Refraction through Rough Surfaces", EGSR (2007).
- Chris Wyman, "An Approximate Image-Space Approach for Interactive Refraction", SIGGRAPH (2005): how games fake the second surface.
