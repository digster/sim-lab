# Shading Models

How light leaves a surface. One ball, one key light and one dim studio,
shaded by five models, from the classic Blinn-Phong of early 3D games to
the microfacet models behind today's engines and a wave-optics effect.

## The problem

When light hits a surface, some is reflected at the surface itself
(specular), and some enters, scatters around and comes back out in all
directions (diffuse). How much goes where depends on the material and on
the angles involved: where the light comes from, where you look from, and
how the surface is oriented. A **BRDF** (bidirectional reflectance
distribution function) `f(l, v)` is that dependence written down: of the
light arriving from direction `l`, how much leaves towards `v`.

A good BRDF for real-time graphics has to look right, conserve energy (a
surface never reflects more than it receives), be cheap, and have
parameters an artist can reason about.

## The algorithms

All five share [`shared/scene.glsl`](shared/scene.glsl): the ball, the
checked floor, the key light with its soft shadow, the studio environment
and the tone mapping. Each algorithm's `material.frag` only defines
`shadeBall`, so the differences you see are the models' own.

| Algorithm | Model | Good at | Weak at |
|-----------|-------|---------|---------|
| [Blinn-Phong](blinn-phong/README.md) | Lambert diffuse + `(n·h)^s` highlight + constant ambient | Cheap, simple | No Fresnel or reflections; everything looks like plastic |
| [Cook-Torrance GGX](cook-torrance/README.md) | Microfacets: GGX distribution, Smith masking, Schlick Fresnel; metallic-roughness; split-sum environment | The standard for physically based games and film previews | Single layer; isotropic |
| [Anisotropic GGX](anisotropic/README.md) | GGX with different roughness along and across a grain | Brushed and spun metals | Needs a tangent direction everywhere |
| [Clear Coat](clear-coat/README.md) | A smooth dielectric layer over a GGX base, with flakes | Car paint, lacquer, varnish | Ignores light bouncing between the layers |
| [Thin-Film Iridescence](thin-film/README.md) | Airy interference in a film, summed over 16 wavelengths | Soap bubbles, oil, coatings | Expensive; film thickness must be modelled |

## What to look for

- **Plastic versus metal.** In Cook-Torrance, slide *Metallic* from 1 to 0
  with the gold colour: the reflections lose their tint and the colour moves
  into the diffuse term. Blinn-Phong cannot make a metal at all.
- **Fresnel.** Orbit until you look across the ball's edge: every physically
  based model reflects more there (*Show: Fresnel* in Cook-Torrance makes it
  visible); Blinn-Phong's highlight does not care.
- **Compare with linked cameras.** Open Cook-Torrance and pick
  **Compare with…** Blinn-Phong: the same light, the same orbit, two
  models. Then compare Cook-Torrance with Anisotropic using similar
  roughness: the isotropic highlight is a round spot, the anisotropic one a
  streak.
- **Layers.** Clear Coat's *Coat off* preset removes the top layer: the
  sharp reflection of the strip light disappears, the paint underneath
  stays.

## Further reading

- James F. Blinn, "Models of Light Reflection for Computer Synthesized
  Pictures", SIGGRAPH (1977).
- Robert L. Cook and Kenneth E. Torrance, "A Reflectance Model for Computer
  Graphics", SIGGRAPH (1981).
- Brian Karis, "Real Shading in Unreal Engine 4", SIGGRAPH course notes
  (2013).
- Romain Guy and Mathias Agopian, [*Physically Based Rendering in Filament*](https://google.github.io/filament/Filament.html):
  the clearest complete description of these models in one place.
- Matt Pharr, Wenzel Jakob and Greg Humphreys, [*Physically Based Rendering*](https://pbr-book.org/) (4th ed.).
