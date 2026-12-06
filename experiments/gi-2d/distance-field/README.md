# Distance Field

The same rays as Brute Force, but each leaps through a distance field
instead of crawling: a few steps across open space instead of hundreds.

## The idea

If you know, at every point, the distance d to the nearest solid thing,
a ray can safely jump d forward: nothing is closer. Near surfaces the
jumps shrink, in open space they are long. This is **sphere tracing**
(Hart, 1996).

The distance field has to be rebuilt whenever the scene changes. **Jump
flooding** (Rong and Tan, 2006) does it on the GPU in log₂(size) passes:

1. Seed: every solid texel knows itself as its nearest solid texel.
2. Each pass, every texel looks at the nearest positions known by the
   eight texels `step` away (and its own) and keeps the closest; `step`
   halves each pass (2048, 1024, …, 1).

Information spreads over the whole scene in a dozen passes, and almost
every texel ends with its exact nearest solid texel.

## How it works

- [`../shared/field.frag`](../shared/field.frag): jump flooding, 13 passes
  per frame (`repeat = 13`), counting its passes in the texel's fourth
  channel.
- [`trace.frag`](trace.frag): as in Brute Force, *Rays* rays per empty
  texel per frame, summed over frames; each traced with
  [`../shared/trace.glsl`](../shared/trace.glsl), which steps by the
  distance to the nearest solid texel's centre minus √½ (its square can
  reach that far towards the ray), and tests the scene texel itself for a
  hit.

A first version decided a hit by the distance falling under a threshold.
Rays along the grid's axes and diagonal rays then met the blocky edges of
lights differently, and every light had a star of bright and dark streaks.
Testing the texel itself fixed it.

## Parameters

As in Brute Force.

## What to look for

- **The same picture as Brute Force**: measured RMS error against the
  reference matches it (13.1 after one second, 7.6 after three).
- **Cheaper rays**: raise *Rays* further than Brute Force can go at the
  same frame rate.

## Limits

- Jump flooding can be wrong for a few texels in awkward configurations
  (Rong and Tan discuss the cases); here it is rebuilt every frame anyway.
- Rays that graze a surface take many short steps; the tracer gives up
  after 64.

## References

- Guodong Rong and Tiow-Seng Tan, "Jump Flooding in GPU with Applications
  to Voronoi Diagram and Distance Transform", I3D (2006).
- John C. Hart, "Sphere Tracing: A Geometric Method for the Antialiased Ray
  Tracing of Implicit Surfaces", The Visual Computer (1996).
