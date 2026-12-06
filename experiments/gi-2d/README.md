# 2D Global Illumination

Light in a flat world you paint: how much light reaches each point from
every direction, with walls casting soft shadows and coloured lights
mixing. Three ways to answer the same question: brute-force rays, rays
that leap through a distance field, and Radiance Cascades.

## The problem

In a scene of lights and walls, the light arriving at a point is the sum,
over every direction, of whatever a ray in that direction meets first: a
light (its colour), a wall (darkness) or nothing. That is the **fluence**:
the average radiance over all directions. It gives soft shadows (a point
half hidden from a light sees half of it) and colour mixing for free, but
it needs many rays per point, and a ray across a large scene is long.

Working in 2D keeps everything visible and fast enough to paint into, and
the ideas are the ones used in 3D: Monte Carlo ray tracing, distance fields
(used for real-time global illumination in Unreal Engine's Lumen) and
Radiance Cascades (Alexander Sannikov, for the game *Path of Exile 2*).

## The algorithms

All three share [`shared/`](shared): the scene you paint (a buffer at half
the pane's size: lights and walls; [`scene.frag`](shared/scene.frag) and
[`pen.frag`](shared/pen.frag) for unbroken strokes), the starting picture
and the tone curve ([`gi.glsl`](shared/gi.glsl)). Distance Field and
Radiance Cascades also share a jump-flood distance field
([`field.frag`](shared/field.frag)) and a sphere tracer
([`trace.glsl`](shared/trace.glsl)).

| Algorithm | Per frame | Converges | Error (RMS against a 30 s Brute Force reference, display values 0–255) |
|-----------|-----------|-----------|------------|
| [Brute Force](brute-force/README.md) | 4 rays per texel, marched a texel at a time | Over seconds, as noise fades | 13.2 after 1 s, 7.6 after 3 s |
| [Distance Field](distance-field/README.md) | 4 rays per texel, leaping by the distance to the nearest surface | The same, at a fraction of the cost per ray | 13.1 after 1 s, 7.6 after 3 s |
| [Radiance Cascades](radiance-cascades/README.md) | The whole answer, recomputed | Every frame, no noise | 11.4 (blur and halos, not noise; 2% too bright on average) |

The reference itself has a little noise left, so the smallest errors are
an upper bound.

## What to look for

- **Paint.** Pick *Light* and a hue and draw; pick *Wall* and draw a
  barrier between two lights; *Erase* to clear. The accumulating
  algorithms start over while you paint and clear up again when you stop;
  Radiance Cascades follows instantly.
- **Soft shadows.** Shadows are sharp near a wall's edge and soften with
  distance, because a small light seen past an edge is partly hidden. All
  three agree; Radiance Cascades softens edges a little more.
- **Noise against bias.** Compare Brute Force after a second with Radiance
  Cascades: grainy but right on average, against smooth but slightly
  wrong.

## Further reading

- Alexander Sannikov, "Radiance Cascades: A Novel Approach to Calculating
  Global Illumination", preprint (2023).
- Guodong Rong and Tiow-Seng Tan, "Jump Flooding in GPU with Applications
  to Voronoi Diagram and Distance Transform", I3D (2006).
- John C. Hart, "Sphere Tracing: A Geometric Method for the Antialiased Ray
  Tracing of Implicit Surfaces", The Visual Computer (1996).
- James T. Kajiya, "The Rendering Equation", SIGGRAPH (1986).
