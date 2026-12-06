# Black Holes

What a black hole with a disk of hot gas around it looks like, and why. The
same disk and starfield are drawn three times: with light travelling in
straight lines, with one small bend per ray, and along the exact paths
light takes around a black hole. Everything that looks strange in the
third picture is gravity bending light.

## The problem

A black hole is dark, and small: for a black hole of mass M, the event
horizon has radius 2M (in units where G = c = 1; for the Sun's mass, 3 km).
What we see is the light around it, and that light does not travel in
straight lines. Close to the hole, gravity bends light so strongly that:

- the far side of the disk shows **over the top and under the bottom** of
  the hole, its light bent around it;
- some light loops round the hole once or more before escaping: a thin,
  bright **photon ring** at the edge of the shadow;
- the **shadow** (the region from which no light reaches us) is 2.6 times
  wider than the horizon: rays that pass within an impact parameter of
  3√3 M are captured;
- the gas orbits at a good fraction of the speed of light, so the side
  coming towards us is **bluer and much brighter** (Doppler beaming), and
  the gas close in is **redder** (gravitational redshift).

The Event Horizon Telescope's images of M87* (2019) and Sagittarius A*
(2022) show the ring and the shadow; the film *Interstellar* (2014) showed
the lifted far side, computed by James et al.

## The algorithms

All three share [`shared/space.glsl`](shared/space.glsl): the starfield
(stars in cells of direction space, a faint galactic band), the disk (a thin
disk from the innermost stable orbit at r = 6M out to *Disk outer radius*,
with the thin-disk temperature profile, coloured as a blackbody, shifted by
the gas's motion and gravity), and the tone curve.

| Algorithm | A ray… | Gets right | Gets wrong |
|-----------|--------|-----------|------------|
| [Flat Space](flat-space/README.md) | goes straight | The disk's shape, its colours and Doppler shifts | Everything gravity does to light |
| [Thin-Lens Deflection](thin-lens/README.md) | goes straight, bends once by 4M/b at its closest approach | Lensed stars far from the hole (the Einstein ring), the shadow's size | The lifted far side (too high), the photon ring (missing) |
| [Schwarzschild Geodesics](schwarzschild/README.md) | follows the exact curved path, stepped for every pixel | All of it, for a non-spinning hole | A spinning (Kerr) hole is lopsided; this one is not |

## What to look for

- **Compare with linked cameras.** Open Schwarzschild Geodesics, then
  **Compare with…** Flat Space, and orbit: the flat ring becomes a hat.
- **Look from above.** Drag the camera up: the geodesics show the thin
  photon ring hugging the shadow; the thin lens has none.
- **The shifts.** Turn off *Doppler and gravitational shifts*: the disk
  becomes the same on both sides. *Show: Redshift* paints the shift: blue
  where light is shifted up (gas coming towards you), red where down.
- **The stars.** Behind the hole, the star field is bent into arcs and
  rings; a star exactly behind it would be a ring.

## Further reading

- Jean-Pierre Luminet, "Image of a Spherical Black Hole with Thin Accretion
  Disk", Astronomy and Astrophysics (1979): the first picture, drawn by
  hand from computed paths.
- Oliver James, Eugénie von Tunzelmann, Paul Franklin and Kip S. Thorne,
  "Gravitational Lensing by Spinning Black Holes in Astrophysics, and in
  the Movie Interstellar", Classical and Quantum Gravity (2015).
- Event Horizon Telescope Collaboration, "First M87 Event Horizon Telescope
  Results. I. The Shadow of the Supermassive Black Hole", Astrophysical
  Journal Letters (2019).
- Riccardo Antonelli, "Starless", rantonels.github.io (2015): a ray tracer
  for Schwarzschild black holes, and its explanation of the light paths.
- Sean M. Carroll, *Spacetime and Geometry* (2004), chapter 5.
