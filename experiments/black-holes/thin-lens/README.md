# Thin-Lens Deflection

Each ray goes straight, bends once at its closest approach to the hole by
Einstein's weak-field angle, and goes straight again. This is how
gravitational lensing by galaxies and stars is computed, and it is good
far from the hole. Close in, it is not.

## The idea

Light passing a mass M at impact parameter b (its closest distance, had it
gone straight) is deflected by

    α = 4M / b

when b is much larger than M (Einstein, 1915; the angle Eddington's 1919
eclipse expedition measured for starlight grazing the Sun: 1.75 arcseconds).
Because the bending happens mostly within a few b of the closest approach,
lensing calculations treat it as one kink there: the **thin-lens**
approximation.

[`lens.frag`](lens.frag) does exactly that:

1. Find the ray's closest approach to the hole and its impact parameter b.
2. If b < 3√3 M ≈ 5.2M, the ray is captured (black), unless the disk is in
   front.
3. Otherwise turn the ray towards the hole by 4/b at the closest point.
4. Look for the disk along the first straight segment, then the second;
   if neither meets it, look up the stars in the bent direction.

The disk's light is the same as in the other algorithms
([`../shared/space.glsl`](../shared/space.glsl)).

## Parameters

As in [Flat Space](../flat-space/README.md): disk size, hottest gas,
shifts, exposure, and the redshift view.

## What to look for

- **What it gets right.** Far from the hole, stars are pushed outwards
  into arcs around an Einstein ring, as in the exact algorithm. The shadow
  has the right size, because the capture rule (b < 3√3 M) is exact.
- **What it gets wrong.** Compare with Schwarzschild Geodesics from the
  same camera: the far side of the disk is lifted much higher and further,
  as a tall arch, because a ray passing close to the hole is bent by the
  whole of 4/b at once (more than 40° at b = 5.2) and then travels
  straight on. Below the hole, a second image of the disk appears in the
  wrong place. And from above, there is no photon ring: the light that
  loops round the hole needs the bending to keep acting along the way.

## Limits

The deflection formula is the first term of a series in M/b; near the
photon sphere the true deflection grows without bound (light can circle
the hole), which no single kink can represent.

## References

- Albert Einstein, "Erklärung der Perihelbewegung des Merkur aus der
  allgemeinen Relativitätstheorie", Sitzungsberichte der Preussischen
  Akademie der Wissenschaften (1915): the 4M/b deflection.
- Peter Schneider, Jürgen Ehlers and Emilio E. Falco, *Gravitational
  Lenses* (1992).
