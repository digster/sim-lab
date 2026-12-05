# Fabric and Fur

Surfaces made of fibres. A microfacet model, the workhorse of physically
based shading, treats a surface as tiny mirrors; fibres are tiny
cylinders, which reflect light into cones around themselves. Velvet, satin,
hair and fur each show a different consequence.

## The problem

A cylinder reflects light differently from a plane. Light hitting a thin
fibre leaves in a **cone** around the fibre's axis, at the same angle to the
axis as it arrived: highlights on fibres are streaks across them, not
spots, and they move along the fibres as you move. Light can also go
*through* a fibre, picking up its colour. And fibres hide and shadow each
other: a pile of them is dark deep down and bright at the tips.

What a surface of fibres looks like then depends on how they are arranged:

- standing up from a surface (velvet): bright at grazing angles, where you
  see the fibres' sides, dark head on, where you see down between them;
- lying along the surface in yarns (woven cloth): highlights that follow
  the weave;
- long, aligned and translucent (hair): two highlights, a white and a
  coloured one;
- a deep pile (fur): softness from self-shadowing.

## The algorithms

All four share [`shared/fabric.glsl`](shared/fabric.glsl): the studio
(a warm key light and a cool rim light; fibres show their character at the
edges), a cushion for the cloths and its table, the backdrop.

| Algorithm | Model | On |
|-----------|-------|----|
| [Velvet](velvet/README.md) | A sheen lobe for fibres standing up (Estevez and Kulla's "Charlie" sheen) | Cushion |
| [Woven Satin](woven-satin/README.md) | Yarns in a plain, twill or satin weave, each lit as fibres (Kajiya-Kay), filtered to an average at a distance | Cushion |
| [Hair](hair/README.md) | Marschner's three lobes (R, TT, TRT); Kajiya-Kay to compare | Ball of combed hair |
| [Shell Fur](shell-fur/README.md) | Strands ray-marched in a layer, bent by gravity, darker deep down | Ball of fur |

## What to look for

- **Glowing edges.** Velvet against *Same colour, matte*: the velvet is
  darker in the middle of the cushion and brighter at its rims.
- **Highlights follow the yarns.** Woven Satin: orbit and the sheen sweeps
  across the cushion along the warp. *Shot silk* changes colour as it goes.
- **Two highlights.** Hair, *Show: R* then *TRT*: the white highlight and
  the coloured one sit at different heights on the ball, because the scales
  tilt the hair's surface.
- **Softness is shadow.** Shell Fur: deep in the fur it is nearly black;
  the tips are bright.

## Further reading

- Alejandro Conty Estevez and Christopher Kulla, "Production Friendly
  Microfacet Sheen BRDF", Sony Pictures Imageworks (2017).
- Piti Irawan and Steve Marschner, "Specular Reflection from Woven Cloth",
  ACM Transactions on Graphics (2012).
- Stephen R. Marschner et al., "Light Scattering from Human Hair Fibers",
  SIGGRAPH (2003).
- James T. Kajiya and Timothy L. Kay, "Rendering Fur with Three Dimensional
  Textures", SIGGRAPH (1989).
- Jerome Lengyel et al., "Real-Time Fur over Arbitrary Surfaces", I3D
  (2001).
