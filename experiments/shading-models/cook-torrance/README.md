# Cook-Torrance GGX

The physically based model behind Unreal, Unity, Filament, glTF and most of
today's real-time rendering: the surface as countless tiny mirrors.

## The idea

A rough surface is modelled as microscopic flat facets, each a perfect
mirror, with normals scattered around the surface normal `n`. Light from
`l` reaches the eye at `v` only via facets whose normal is the half vector
`h`. The specular BRDF counts them:

```
f_spec = D(h) · G(l, v) · F(v·h) / (4 (n·l)(n·v))
```

- **D**, the normal distribution: what fraction of facets face `h`. GGX
  (Trowbridge-Reitz; Walter et al. 2007) has a sharp peak and long tails,
  so highlights fade with a soft glow as on real materials. Its width is
  `α = roughness²` ("perceptual" roughness, so the slider feels linear).
- **G**, masking and shadowing: facets hidden from the light or the eye by
  other facets (Smith, height-correlated; combined with the denominator
  into a visibility term `V`).
- **F**, Fresnel: how much a facet reflects at that angle. Schlick's
  approximation `F0 + (1 − F0)(1 − v·h)⁵` starts at the head-on reflectance
  `F0` and rises to 1 at grazing angles.

**Metallic-roughness**: dielectrics (plastic, wood, skin) reflect about 4%
head-on, uncoloured, and show their colour in the diffuse term; metals
reflect their colour (`F0 = base colour`) and have no diffuse. A single
`metallic` value blends the two.

**Energy conservation**: light reflected specularly is taken out of the
diffuse term, `(1 − F)`.

**The studio's light** uses the *split-sum approximation* (Karis 2013): the
environment blurred by roughness (here an analytic blur of
`environment()`), times the BRDF pre-integrated over all directions, a
scale and a bias on `F0` that depend only on `n·v` and roughness (an
analytic fit here, `environmentBRDF`).

## How it works

All in [`material.frag`](material.frag): `distributionGGX`,
`visibilitySmithGGX`, `fresnelSchlick` (in the shared scene),
`environmentBRDF`, and `shadeBall`, which adds the direct light and the
studio light, specular and diffuse. *Show* isolates one part.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Base colour | Diffuse colour for dielectrics, reflection colour for metals |
| Metallic | 0: dielectric, 1: metal |
| Roughness | 0.02: mirror; 1: chalk |
| Show | Everything, direct light only, studio light only, specular only, diffuse only, or the Fresnel term itself |

## What to look for

- **Roughness spreads, it does not dim.** As roughness rises the highlight
  widens and its peak falls, but the energy stays about the same.
- **Metals are coloured mirrors.** *Polished copper* and *Chrome*: the
  strip light and the floor reflect in the metal's colour.
- **Fresnel at the rim.** *Red plastic* with *Show: Fresnel*: 4% in the
  middle, rising to white at the edges. The plastic's rim reflects the
  studio, as real plastic does.
- **Studio versus light.** *Show: Studio light only* versus *Direct light
  only*: on a smooth metal almost everything comes from the environment.

## Limits

- One layer, isotropic (see the Anisotropic and Clear Coat algorithms).
- Single scattering: light bouncing between facets before leaving is lost,
  so very rough metals come out a little dark (multiple-scattering
  compensation, Kulla & Conty 2017, fixes it).
- The environment here is analytic, not a captured, prefiltered map.

## References

- Robert L. Cook and Kenneth E. Torrance, "A Reflectance Model for Computer
  Graphics", SIGGRAPH (1981).
- Bruce Walter et al., "Microfacet Models for Refraction through Rough
  Surfaces", EGSR (2007): GGX.
- Eric Heitz, "Understanding the Masking-Shadowing Function in
  Microfacet-Based BRDFs", JCGT (2014).
- Brian Karis, "Real Shading in Unreal Engine 4" (2013), and "Physically
  Based Shading on Mobile" (2014): the analytic environment BRDF.
- [Filament's documentation](https://google.github.io/filament/Filament.html), sections 4.4–4.7.
