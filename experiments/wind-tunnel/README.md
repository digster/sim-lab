# Wind Tunnel

Air flowing past things. In two dimensions, past a cylinder, an airfoil or a
flat plate, three ways: the exact flow of an ideal fluid, a grid solver for
the Navier-Stokes equations, and a lattice gas whose averages obey them. In
three, round a whole car that is weighed as it goes, and round a whole wing.

## The problem

Air at everyday speeds is an incompressible fluid with a little viscosity.
Its motion obeys the **Navier-Stokes equations**: momentum carried along by
the flow, pushed by pressure differences, smoothed by viscosity, with no
divergence anywhere. Round an obstacle, what happens depends mostly on one
number, the **Reynolds number** `Re = U D / ν`: speed times size over
viscosity.

- At low Re the flow is smooth and steady, with a pair of eddies standing
  behind a cylinder.
- From Re ≈ 47 the eddies start to shed, one side then the other, into a
  **Kármán vortex street** (the hum of wires in the wind, the swirls behind
  islands in satellite images).
- An airfoil turns the flow downwards and is pushed up: **lift**. Tilt it
  too far and the flow separates from its top: it **stalls**.

In three dimensions there is more to see. A wing has ends, and air slips
round them; a car has a road under it and other cars in front. What drivers
and pilots care about are two forces: **drag** along the wind and **lift**
across it.

The algorithms here range from a formula to a simulation of 630,000 cells.

## The algorithms

The first three share [`shared/tunnel.glsl`](shared/tunnel.glsl): the tunnel
(2.5 × 1, 400×160 cells), the obstacles (a cylinder; an airfoil and a
flat plate made by the Joukowski transform, with an exact inside test), the
display and the colour maps.

| Algorithm | How | Shows | Misses |
|-----------|-----|-------|--------|
| [Potential Flow](potential-flow/README.md) | Exact: complex potential, Joukowski transform, Kutta condition | Streamlines, lift, pressure | Viscosity: no drag, no wake, no stall |
| [Navier-Stokes Grid](navier-stokes/README.md) | Stable fluids on a grid: advect, then project to divergence-free | Wakes, vortex street, stall | Real viscosity (numerical diffusion stands in) |
| [Lattice Boltzmann](lattice-boltzmann/README.md) | D2Q9 populations streaming and colliding, on the GPU | Vortex streets at a chosen Reynolds number | Compressibility at high speeds |
| [Car in the Tunnel](car-3d/README.md) | D3Q19 lattice Boltzmann in 3D, on the GPU | Live drag and lift, rear wings, ground effect, slipstreaming | Fine detail: drag comes out about three times too high |
| [Wing in the Tunnel](wing-3d/README.md) | Vortex lattice: a wing as a net of whirlwinds | Lift, induced drag, tip vortices, ground effect, flying in a wake | Friction and stall |

## What to look for

- **No wake in theory.** Potential Flow's cylinder: the streamlines close
  up behind it as they opened in front. In the two simulations, a wake
  trails behind. Ideal flow has no drag at all (d'Alembert's paradox);
  viscosity, however small, is what makes the difference.
- **The vortex street.** Lattice Boltzmann at *Vortex street (Re 150)*:
  vortices of alternating spin shed from each side. *Steady eddies
  (Re 30)*: two standing eddies, no shedding.
- **Lift.** The airfoil in Potential Flow: streamlines crowd over the top
  (faster air, lower pressure, *View: Pressure*).
- **Stall.** *Airfoil, stalled* in the simulations: the smoke leaves the top
  of the wing near the front and the wake is wide and unsteady. Potential
  flow at the same angle shows nothing wrong.
- **What lift costs.** A 2D wing has none of the drag that the whole wing in 3D
  pays for its tips. Put it near the ground and the price falls.
- **Two cars.** Tuck in behind another and the drag falls by a third.
- **Walls.** In the 2D simulations, drag across the tunnel to draw your own
  obstacles.

## Further reading

- Ludwig Prandtl and Oskar Tietjens, *Fundamentals of Hydro- and
  Aeromechanics* (1934).
- John D. Anderson Jr., *Fundamentals of Aerodynamics* (6th ed., 2017),
  chapters 3–4 (potential flow, Joukowski airfoils).
- Jos Stam, "Stable Fluids", SIGGRAPH (1999).
- Timm Krüger et al., *The Lattice Boltzmann Method: Principles and
  Practice* (2017).
- Joseph Katz and Allen Plotkin, *Low-Speed Aerodynamics* (2nd ed., 2001).
- Milton Van Dyke, *An Album of Fluid Motion* (1982): photographs of these
  flows.
