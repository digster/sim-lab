# Terrain and Erosion

Mountains from noise, and the weather that wears them down. One mountain
range, built from fractal noise, eroded three ways: by rock slumping
downhill, by a sheet of rainwater flowing over the whole grid, and by
raindrops followed one at a time.

## The problem

Landscapes are shaped at every scale: ranges hundreds of kilometres long,
valleys, gullies, boulders. **Fractal noise** imitates that cheaply: add up
noise at doubling frequencies and shrinking amplitudes, and you get
something that looks like mountains from a distance. Up close it looks
wrong, because nothing in it ever flowed: every slope is as rough as every
other, valleys do not join into networks, and nothing collects at the
bottom.

Real land is noise that has been **eroded**. Loose rock slides until slopes
are no steeper than it can stand (its angle of repose). Water runs
downhill, gathers into streams that dig valleys where they run fast, and
drops what it carries where it slows: on valley floors, in lakes, in fans
at the foot of slopes. Simulating that, even crudely, turns noise into
something that reads as land.

## The algorithms

The three erosion algorithms start from the same range:
`startingHeight` in [`shared/land.glsl`](shared/land.glsl) (five octaves of
gradient noise on a broad dome; [`droplet-erosion/land.py`](droplet-erosion/land.py)
is the same formula in NumPy). The 3D algorithms share the colouring, sun,
sky and haze; the erosion algorithms find the point under the pointer once
per step in [`shared/aim.frag`](shared/aim.frag).

| Algorithm | What moves material | Runs on | Drawn as |
|-----------|---------------------|---------|----------|
| [Fractal Noise](fractal-noise/README.md) | Nothing: the height is a formula | GLSL, per vertex | 3D mesh (400×400) |
| [Thermal Erosion](thermal-erosion/README.md) | Gravity: rock slides where the slope is steeper than the angle of repose | GLSL buffers, 256×256 | 3D mesh lifted by the simulation |
| [Hydraulic Erosion](hydraulic-erosion/README.md) | Water as a shallow sheet in pipes between cells, carrying sediment; steep banks collapse | GLSL buffers, 256×256 | 3D mesh, with the water |
| [Droplet Erosion](droplet-erosion/README.md) | Single raindrops rolling downhill, each picking up and dropping soil | Python (NumPy) | Shaded relief map from above |

## What to look for

- **Noise has no history.** In Fractal Noise, switch between the four kinds
  and look for a valley that drains into another: there are none. The
  ridged multifractal is sharp and alpine; domain warping folds the hills
  into swirls that look eroded, but nothing has flowed.
- **Slumping versus carving.** Thermal Erosion rounds peaks into cones and
  leaves every slope at one angle; it never digs a valley. Hydraulic
  Erosion cuts valleys that branch into each other, and fills the hollows
  between them with lakes.
- **Sheet versus drops.** Hydraulic Erosion and Droplet Erosion start from
  the same land. The sheet of water erodes every slope a little and fills
  every hollow with a lake; the drops cut radial gullies down the flanks of
  each peak and fill the basins with flat sediment plains.
- **Where it went.** *Show: Erosion and deposition* (Hydraulic and Droplet)
  colours the ground by how far it has been lowered (red) or raised (blue)
  since the start. Droplet Erosion also prints how much soil was eroded,
  laid down and carried off the edges when its drops are spent.
- **Press on the land.** Thermal Erosion drops rock there, which slumps
  into a cone; Hydraulic Erosion starts a cloudburst; Droplet Erosion rains
  on the spot.

## Further reading

- F. Kenton Musgrave, Craig E. Kolb and Robert S. Mace, "The Synthesis and
  Rendering of Eroded Fractal Terrains", SIGGRAPH (1989): fractal terrain,
  thermal and hydraulic erosion together.
- David S. Ebert et al., *Texturing and Modeling: A Procedural Approach*
  (3rd ed., 2003), Musgrave's chapters on fractal terrain.
- Xing Mei, Philippe Decaudin and Bao-Gang Hu, "Fast Hydraulic Erosion
  Simulation and Visualization on GPU", Pacific Graphics (2007).
- Hans Theobald Beyer, "Implementation of a Method for Hydraulic Erosion",
  bachelor's thesis, Technische Universität München (2015).
- Eric Galin et al., "A Review of Digital Terrain Modeling", Computer
  Graphics Forum (2019): a survey of noise, erosion and the rest.
