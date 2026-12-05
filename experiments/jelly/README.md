# Jelly

Light inside a translucent dessert. One jelly on a plate, backlit by a warm
key light, rendered four ways: two tricks from games, a ray-marched volume,
and a random-walk path tracer as the reference. Click it and it wobbles.

## The problem

Light does not stop at a jelly's surface. Most of it goes in, travels
through the gel and comes out somewhere else, changed on the way:

- **Absorption** takes out some colours more than others: strawberry jelly
  absorbs green and blue and lets red through, more of it the further it
  travels (thin edges glow pale, the thick middle is deep red).
- **Scattering** by tiny particles (fat droplets in milk, crystals in wax)
  turns light into new directions. A little scattering gives a glowing
  haze; a lot makes light diffuse through the whole volume, which is what
  makes milk, wax, jade and skin look soft rather than painted.

Together these are **subsurface scattering**. Physically, the jelly is a
**participating medium** with an absorption coefficient `σa` and a
scattering coefficient `σs` per unit length (extinction `σt = σa + σs`),
a **phase function** saying where scattered light goes, and a refractive
surface around it. Computing the light that comes out means following
paths through the volume, which is expensive; real-time renderers fake it.

## The algorithms

All four share [`shared/scene.glsl`](shared/scene.glsl) (the jelly as a
distance field, the medium's coefficients, the plate, table, room and
lights) and [`shared/wobble.frag`](shared/wobble.frag), a damped spring in a
2×1 buffer that shears the jelly when you poke it. Each algorithm's own file
only decides how light behaves at and inside the jelly.

| Algorithm | How | Good at | Weak at |
|-----------|-----|---------|---------|
| [Wrap Lighting](wrap-lighting/README.md) | Opaque shading whose falloff wraps past the terminator, the extra band tinted | Cheap softness | No light through the jelly at all |
| [Thickness Translucency](translucency/README.md) | Adds a glow towards a light behind, dimmed by the thickness it crosses | Backlit thin parts, cheaply | No real scattering: a lobe, not a glow through the volume |
| [Single Scattering](single-scattering/README.md) | Ray-march the volume; key light scattered once towards the eye | Clear, lightly hazy jelly; refraction | Too dark when light scatters many times |
| [Random Walk](random-walk/README.md) | Volumetric path tracing: random flights and scatterings until the path leaves | Everything, milky ones included | Noisy at first; slower |

## What to look for

- **Painted versus lit through.** Compare Wrap Lighting with Single
  Scattering (**Compare with…**): the first is a red solid with a soft
  edge; the second shows the plate and the table through the jelly, deep
  red where it is thick and bright where the key light shines through.
- **Milk pudding.** The same preset in Single Scattering and Random Walk:
  single scattering comes out dark grey, the random walk creamy white. In
  the middle of the jelly we measured a mean display value of 0.07 against
  0.49 (about 40 times less light in linear terms). Light in milk scatters
  many times before it leaves; counting only the first scattering loses
  nearly all of it.
- **Thickness.** In Thickness Translucency, *Show: Thickness towards the
  light* shows the distance the key light crosses: the ribs and the edges
  are thin and glow; the core is thick and dark.
- **The wobble.** Click the jelly or press Space. The spring shears the top
  more than the base; in Random Walk the picture restarts while it moves
  and refines again once it is still.

## Further reading

- Henrik Wann Jensen, Stephen R. Marschner, Marc Levoy and Pat Hanrahan,
  "A Practical Model for Subsurface Light Transport", SIGGRAPH (2001).
- Colin Barré-Brisebois and Marc Bouchard, "Approximating Translucency for
  a Fast, Cheap and Convincing Subsurface Scattering Look", GDC (2011).
- Matt Pharr, Wenzel Jakob and Greg Humphreys, [*Physically Based Rendering*](https://pbr-book.org/) (4th ed.), chapters 11 and 14 (volume scattering and volumetric light transport).
- Julian Fong, Magnus Wrenninge, Christopher Kulla and Ralf Habel,
  "Production Volume Rendering", SIGGRAPH course (2017).
