# 3D Smoke

GPU Fluid's method in three dimensions: a 64 × 64 × 64 volume of air with
hot smoke rising through it, kept swirling by vorticity confinement, and
drawn by marching rays through the volume with light that has itself
passed through the smoke (self-shadowing). A floor catches the shadow.
Drag to orbit.

## The idea

**The simulation** is Stam's stable fluids, as in GPU Fluid, one dimension
up (Fedkiw, Stam and Jensen, 2001). Each step:

1. **Advect** the velocity along itself: each voxel looks back along the
   flow (semi-Lagrangian) and takes the velocity found there.
2. **Forces**: *buoyancy* pushes hot smoke up and heavy smoke down
   (f = 25 b T − 4 ρ, in voxels per second², for temperature T and density
   ρ); *vorticity confinement* measures the flow's spin ω = ∇ × u and pushes
   round the places where it peaks (f = ε (∇|ω| / |∇|ω||) × ω), putting back
   the small swirls that interpolation smooths away; the source pushes too.
3. **Project**: solve ∇²p = ∇ · u for the pressure (20 Jacobi iterations,
   starting from last step's answer) and subtract ∇p, leaving a flow that
   neither compresses nor expands.
4. **Advect the smoke** (density and temperature) with the new velocity;
   heat fades fast, smoke slowly.

Walls and floor stop the flow; the top is open (pressure held at zero), so
smoke can leave.

**The volume in a 2D buffer.** The shader runtime's buffers are 2D, so the
64 slices of the volume are laid out as an 8 × 8 grid of 64 × 64 tiles in
a 512 × 512 buffer (an atlas). Exact reads compute the tile and texel;
smooth (trilinear) reads let the hardware filter within a slice and blend
two slices by hand, keeping the point half a texel inside its tile so the
filter never reaches into the next slice.

**Rendering.** For each pixel, march the ray through the box in steps of
1.5 voxels; at each sample, the smoke takes a share a = 1 − e^(−σρ) of the
remaining view, and sends back light: the sunlight reaching that voxel
times a, plus a little skylight. How much sunlight reaches each voxel is
computed once a step for the whole volume (the *shadow* pass marches from
every voxel towards the light), so the image needs one extra read per
sample instead of a shadow ray per sample. Hot smoke can also glow.

## How it works

| File | Buffer | What it does |
|------|--------|--------------|
| [`common.glsl`](common.glsl) | | The atlas layout, `FETCH` (one voxel) and `SAMPLE` (trilinear), the light, the sources |
| [`curl.frag`](curl.frag) | `curl` | ω = ∇ × u of last step's velocity, and \|ω\| |
| [`velocity.frag`](velocity.frag) | `velocity` | Advection, buoyancy, vorticity confinement, the source, walls |
| [`divergence.frag`](divergence.frag) | `divergence` | ∇ · u |
| [`pressure.frag`](pressure.frag) | `pressure` | Jacobi iterations, repeated 20 times a step |
| [`project.frag`](project.frag) | `projected` | u − ∇p |
| [`smoke.frag`](smoke.frag) | `smoke` | Density and temperature, advected, added, faded |
| [`shadow.frag`](shadow.frag) | `shadow` | The light reaching each voxel (24 samples towards the light) |
| [`image.frag`](image.frag) | | Ray marching, the floor and its shadow |

A step is 1/60 s; *Steps per frame* sets how many run each frame.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Source | A rising plume (flickering, its push wandering slowly), two jets meeting, or short puffs |
| Buoyancy | How strongly heat lifts the smoke |
| Swirl (vorticity confinement) | ε: 0 gives a smooth column; higher, more billows |
| Smoke thickness | σ, how much light a unit of smoke blocks |
| Glow of hot smoke | Emission from the hot core, dull red to yellow |
| Steps per frame | 0 pauses the smoke while the camera still turns |

## What to look for

- **Swirl.** *No swirl*: the plume bends as its source wanders but stays a
  smooth tube; the default (5) billows and branches. The difference is vorticity
  confinement alone: the solver's interpolation damps small eddies, and
  confinement feeds them back.
- **Self-shadowing.** The side of the plume away from the light is darker,
  and so is the floor beneath it, even though the image samples the light
  only once per point.
- **Puffs.** Each short burst rises as a separate blob whose edge rolls up
  (a mushroom cap from the side): the start of a vortex ring, too coarse at
  64 voxels across to see as a ring.
- **Two jets** meet in the middle and rise together.
- **Speed.** 60 frames a second in the app at the default settings: 26
  passes over the 262,144 voxels a step (20 of them the pressure solve),
  then the ray march.

## Limits

- 64 voxels across: fine detail is beyond it, and semi-Lagrangian
  advection smooths what there is (hence the confinement). Doubling the
  resolution means eight times the voxels.
- Jacobi iterations converge slowly: 20 a step leave some divergence
  behind (a multigrid or conjugate-gradient solver would remove more for
  the same work).
- Single scattering only, with a uniform skylight: real smoke also scatters
  light it has already scattered, which brightens dense smoke from inside.

## References

- Ronald Fedkiw, Jos Stam and Henrik Wann Jensen, "Visual Simulation of
  Smoke", SIGGRAPH (2001).
- Jos Stam, "Stable Fluids", SIGGRAPH (1999).
- Keenan Crane, Ignacio Llamas and Sarah Tariq, "Real-Time Simulation and
  Rendering of 3D Fluids", *GPU Gems 3*, chapter 30 (2007): the same
  pipeline on a GPU, rendered by ray marching.
- Robert Bridson, *Fluid Simulation for Computer Graphics*, second edition
  (2015).
