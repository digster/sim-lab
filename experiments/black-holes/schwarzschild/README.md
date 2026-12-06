# Schwarzschild Geodesics

Each pixel's ray is traced along the exact path light takes around a
non-spinning black hole. The far side of the disk shows over and under the
shadow, a thin photon ring hugs the shadow's edge, and the stars behind are
bent into rings.

## The idea

Around a non-spinning mass M (the Schwarzschild solution of general
relativity), light moves in a plane through the hole's centre, and its
orbit r(φ) obeys, with u = 1/r,

    d²u/dφ² + u = 3M u².

Without the right-hand side this is a straight line; the term 3Mu² is
gravity bending light. It matters only close in (u large): far away the
path is straight with a small kink of about 4M/b, which is the thin-lens
approximation.

The same paths come from integrating, in ordinary 3D coordinates, a
fictitious force

    d²x/dλ² = −(3/2) h² x / r⁵,    h = |x × dx/dλ| (constant),

which reproduces the orbit equation exactly (differentiate and see) and is
easy to step through for every pixel at once. This trick is the one
Riccardo Antonelli's ray tracer *Starless* explains.

## How it works

[`geodesic.frag`](geodesic.frag), per pixel:

1. Start at the camera with the pixel's direction.
2. Step with velocity Verlet, with steps proportional to r² (short near the
   hole, up to one unit far away; *Step size* scales them), up to 400
   steps.
3. After each step, check whether the segment crossed the plane y = 0
   inside the disk; if so, the ray sees the disk there. A ray can cross
   the plane several times (passing under the hole and coming back over
   it): the first crossing inside the disk wins.
4. Stop when the ray falls inside the horizon (black) or is far away and
   heading out: then it sees the stars in its final direction.

The disk's light ([`../shared/space.glsl`](../shared/space.glsl),
`diskLight`): blackbody gas with the thin-disk temperature profile, seen
shifted by g = √(1 − 3M/r) / (1 − Ω L) (Ω the gas's angular speed, L the
light's angular momentum about the disk's axis, which the path conserves),
so the gas coming towards the camera is bluer and brighter (by g⁴: at
r = 8M seen edge on, about 20 times brighter than the receding side, from
the formula) and the gas close in is redder.

## Parameters

As in [Flat Space](../flat-space/README.md), plus *Step size*: larger steps
are faster but blur the photon ring and can step over the disk.

## What to look for

- **The hat.** From nearly edge on, the far side of the disk arches over
  the top of the shadow (and a thin sliver under the bottom). That arch is
  the back of the disk, seen by light that went over the hole.
- **The photon ring.** Drag the camera up and look down: a thin bright
  ring sits at the shadow's edge, light from the disk that went round the
  hole before reaching you. Thin Lens has no such ring.
- **The shadow** has radius 3√3 M ≈ 5.2M, 2.6 times the horizon's: every
  ray aimed closer is captured.
- **Stars inside the arch**: between the disk's inner edge and the shadow
  you see stars from behind the hole, lensed.
- **Doppler beaming**: toggle *Doppler and gravitational shifts*.

## Limits

- No spin: real black holes spin (Kerr), which drags light around and
  makes the shadow lopsided.
- The disk is a thin, opaque sheet; real disks are thick, turbulent and
  partly transparent.
- Brightness from the shift is a blackbody seen at g times its temperature;
  the disk's own variation is a texture, not a simulation.
- Up to 400 steps per pixel, every frame: the heaviest of the three.

## References

- Jean-Pierre Luminet, "Image of a Spherical Black Hole with Thin Accretion
  Disk", Astronomy and Astrophysics (1979).
- Riccardo Antonelli, "Starless", rantonels.github.io (2015).
- Oliver James et al., "Gravitational Lensing by Spinning Black Holes in
  Astrophysics, and in the Movie Interstellar", Classical and Quantum
  Gravity (2015).
- Don N. Page and Kip S. Thorne, "Disk-Accretion onto a Black Hole",
  Astrophysical Journal (1974): the disk's temperature profile.
