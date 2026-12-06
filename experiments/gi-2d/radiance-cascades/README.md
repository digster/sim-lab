# Radiance Cascades

The whole answer every frame, without noise. Probes near each point trace
short rays in a few directions; coarser probes further out trace longer
rays in more directions; each level merges the one above (Alexander
Sannikov, 2023).

## The idea

Look at the light around a point. Nearby things change quickly as you move
the point but cover wide angles, so they need **many probe positions** but
**few directions**. Far-away things look almost the same from neighbouring
points but are small, so they need **few positions** but **many
directions**. Sannikov calls this the penumbra condition, and builds the
answer from **cascades** that trade one for the other:

| Cascade | Probes every | Directions | Traces from–to (texels) |
|---------|--------------|------------|-------------------------|
| 0 | 2 texels | 4 | 0–2 |
| 1 | 4 | 16 | 2–10 |
| 2 | 8 | 64 | 10–42 |
| 3 | 16 | 256 | 42–170 |
| 4 | 32 | 1024 | 170 to the end of the ray |

Each cascade needs the same number of rays (probes × directions), and
every cascade fits in a texture the size of the scene: a probe's directions
fill a small block of texels.

**Merging.** Working from the top down, each ray of cascade k traces its
own short interval. If it hits something, that is its light. If it gets
through, it adds what lies beyond: cascade k + 1's light in the four
directions that split this one, interpolated between cascade k + 1's four
nearest probes. After merging, cascade 0 holds, for 4 directions at every
other texel, the light from all distances; their average is the fluence.

## How it works

- [`cascades.glsl`](cascades.glsl): the layout (block size, interval,
  direction and probe of a texel) and the 16 texels of the cascade above
  to merge, with their weights.
- [`c4.frag`](c4.frag) … [`c0.frag`](c0.frag): one buffer per cascade,
  listed top first so each reads the one above as it was just computed.
  Rays are traced through the jump-flood distance field
  ([`../shared/field.frag`](../shared/field.frag),
  [`../shared/trace.glsl`](../shared/trace.glsl)).
- [`image.frag`](image.frag): cascade 0's four directions averaged,
  interpolated between its probes.

With the scene, the pen and the distance field that is eight buffers, the
most a shader algorithm may have.

## Parameters

Painting and exposure, as in the other algorithms. There is nothing to
converge, so no *Rays*.

## What to look for

- **No noise**, from the first frame, and it follows your brush at once.
- **Its errors.** Compare with Brute Force left to converge: shadow edges
  are blurrier and lights have soft halos. Measured against a 30-second
  Brute Force reference: RMS error 11.4 (display values 0–255), and 2%
  too bright on average. It is bias, not noise: it does not go away by
  waiting.
- **Where it comes from.** A ray of cascade k ends at its probe's interval,
  but cascade k + 1's rays start from *its* probes, up to a probe spacing
  away; the light beyond is interpolated between probes rather than traced
  from here. Sannikov's "bilinear fix" (tracing to each of the four upper
  probes) reduces it, at four times the cost of merging.

## Limits

- Light leaks and halos at cascade boundaries, as above.
- Light can leak past thin walls: beyond its own interval, a ray's light is
  interpolated between upper probes, some of which may sit on the wall's
  other side.
- Fixed at five cascades: the top one traces to the end of each ray.

## References

- Alexander Sannikov, "Radiance Cascades: A Novel Approach to Calculating
  Global Illumination", preprint (2023).
