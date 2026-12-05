# Surface Detail

How to make a flat polygon look bumpy. One slab of bricks, cobblestones or
rippled sand under a low sun, drawn four ways: normal mapping, parallax
mapping, parallax occlusion mapping, and real ray-marched displacement.

## The problem

Modelling every brick's bevel and every grain of sand as geometry costs
triangles nobody can afford across a whole game world. So surfaces are
drawn as flat polygons with the relief kept in a **height map** (or a
normal map made from one), and the shader tries to suggest the relief from
it. Each trick suggests a little more of it, at a little more cost:

- **lighting** (which bumps face the sun),
- **parallax** (deeper parts shift against higher ones as you move),
- **occlusion** (bumps hide what is behind them),
- **self-shadowing** (bumps shade their neighbours),
- **silhouettes** (the outline of the relief at the polygon's edge).

Only real geometry gets all five.

## The algorithms

All four share [`shared/surface.glsl`](shared/surface.glsl): the slab (its
top is the plane y = 0; the relief goes down from it by up to *Relief
depth*), the three height fields, their colours, the sun and the sky.

| Algorithm | Lighting | Parallax | Occlusion | Self-shadow | Silhouette | Cost per pixel |
|-----------|:-:|:-:|:-:|:-:|:-:|----------------|
| [Normal Mapping](normal-mapping/README.md) | ✓ | | | | | One lookup |
| [Parallax Mapping](parallax-mapping/README.md) | ✓ | roughly | | | | Two lookups |
| [Parallax Occlusion](parallax-occlusion/README.md) | ✓ | ✓ | ✓ | ✓ | | A short march (32 steps) |
| [Displacement](displacement/README.md) | ✓ | ✓ | ✓ | ✓ | ✓ | A march through real geometry |

## What to look for

- **Orbit low.** Drag the camera down until you look across the slab. The
  normal-mapped bricks stay painted on; the parallax-mapped ones smear; the
  occlusion-mapped ones hold up; only the displaced ones keep their shape.
- **The edge.** Look at the slab's front edge: three of the four end in a
  straight line, because they still draw on the flat polygon; displacement
  shows the bricks' real profile.
- **A low sun.** *Brick wall, low sun*: self-shadowing fills the mortar
  lines with shadow in Parallax Occlusion and Displacement; Normal Mapping
  can only darken the slopes.
- **Compare with linked cameras.** Open Parallax Occlusion and pick
  **Compare with…** Displacement, then orbit low together.

## Further reading

- James F. Blinn, "Simulation of Wrinkled Surfaces", SIGGRAPH (1978): bump
  mapping.
- Tomomichi Kaneko et al., "Detailed Shape Representation with Parallax
  Mapping", ICAT (2001).
- Terry Welsh, "Parallax Mapping with Offset Limiting" (2004).
- Natalya Tatarchuk, "Dynamic Parallax Occlusion Mapping with Approximate
  Soft Shadows", I3D (2006).
- Tomas Akenine-Möller et al., *Real-Time Rendering* (4th ed.), section
  6.8, "Parallax Mapping".
