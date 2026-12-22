# Car in the Tunnel (3D)

Air round a whole car, worked out on the graphics card while the car is
weighed on every frame: how hard the wind drags it back, and lifts it or
presses it down.

## The idea

**Lattice Boltzmann** ([explained in 2D](../lattice-boltzmann/README.md)) takes
air as populations of particles hopping between cells. In three dimensions
there are 19 ways to hop, and a tunnel of 630,000 cells. Two things are new
here.

**Storing less.** Nineteen numbers a cell would need five textures written at
once, and at this precision Apple's graphics chips allow four. But after a collision the populations carry nothing beyond ten
numbers: how much air, how it moves, and the six parts of its internal
friction. Keep those, and work the populations out when they are wanted. That
is the **regularised** model, and it is steadier into the bargain.

**Weighing the car.** Where a population hops into the car it bounces back,
and the car has been given twice its momentum. Add that up over the whole
surface and you have the force: drag along the wind, lift upwards. As a
*coefficient* it is divided by what the wind would push on a flat plate as
large as the car seen from the front.

## How it works

- [`lattice.ts`](lattice.ts): the 19 ways, and the ten numbers there and back.
- [`shaders.ts`](shaders.ts), `STEP_FS`: one step. Gather from the neighbours
  (bouncing off car and road), find density and velocity, thicken the air
  where it is sheared hard to stand in for eddies too small for the cells
  (**Smagorinsky**), and mix in 8% of the friction as found from neighbours'
  velocities, without which the lattice rings like a checkerboard. The road
  moves with the wind, as it does under a real car.
- `FORCE_FS` and `SUM_FS`: the push on every cell, added up 64 at a time.
- [`shapes.ts`](shapes.ts): the cars, as distances to a surface, turned into
  cells for the air and triangles for the eye.
- The open sides, top and outlet let sound and eddies out. The last ten cells
  before them are thicker, so that eddies die down first.

[`tests/reference/tunnel.c`](../tests/reference/tunnel.c) is the same step in
plain C, made to check the shader and to measure settled flows for this page.

## Parameters

| Parameter | Effect |
|-----------|--------|
| In the tunnel | Saloon, sports car, lorry, the Ahmed body used in real tunnels, a wing, a ball |
| Rear wing, its angle and height | Downforce at the back |
| Gap under the car | Ground effect |
| Car in front | Slipstreaming. The tunnel grows by a third to hold both |
| Road moves with the wind | Off: a layer of slow air builds up on it |
| Reynolds number | How thin the air is |
| Cells | More is truer and slower |
| Show | Smoke, or a slice down the middle: speed, pressure, spin |

## What to look for

Medium cells, Reynolds number 10,000, after five car lengths of wind:

| In the tunnel | Drag | Lift |
|---|---:|---:|
| Saloon | 1.04 | 0.57 |
| Saloon, another 0.1 lengths ahead | **0.70** | 0.23 |
| Saloon, another 0.3 lengths ahead | 0.94 | 0.11 |
| Sports car, no rear wing | 1.02 | 0.71 |
| Rear wing flat | 1.00 | 0.52 |
| Rear wing at 18° | 0.95 | 0.36 |
| Rear wing at 40° | 0.98 | **0.18** |
| The same at 18°, higher off the road (0.1) | 1.07 | 0.00 |
| Lorry | 1.25 | 0.32 |

- **Slipstreaming.** Nose to tail, the second car is a third easier to push. At
  0.3 lengths a tenth is left.
- **The rear wing** takes away three quarters of the lift by 40°, and hardly
  costs any drag here, since it also tidies the wake.
- **Smoke** (*Show*) climbs over the bonnet, hugs the roof, lets go at the boot and turns
  back on itself behind.
- **Give it time.** The numbers jump about at first: sound from the sudden start
  has to leave. The panel says when it is worth reading.

## Limits

- **Drag is about three times a real car's** (0.3 or so). The car is 58 cells
  long, so corners are steps, and the air is far thicker for its size than on a
  road (Reynolds 10,000, not 5 million): it lets go early and leaves a wide
  wake. Compare shapes here; do not quote the numbers.
- Checked against a ball, whose drag is known at every Reynolds number: at 100
  it comes to 1.27 to 1.29 against 1.09. Bouncing back half-way makes a ball of
  13 cells about half a cell bigger than it is.
- Lift from the gap under the car is not to be trusted at 3 cells of gap.

## References

- Jonas Latt and Bastien Chopard, "Lattice Boltzmann method with regularized
  pre-collision distribution functions", Mathematics and Computers in
  Simulation 72 (2006).
- Jérôme Jacob, Orestis Malaspinas and Pierre Sagaut, "A new hybrid recursive
  regularised Bhatnagar-Gross-Krook collision model for Lattice Boltzmann
  method-based large eddy simulation", Journal of Turbulence 19 (2018).
- Syed Ahmed, Günter Ramm and Gunter Faltin, "Some Salient Features of the
  Time-Averaged Ground Vehicle Wake", SAE 840300 (1984).
- Wolf-Heinrich Hucho (ed.), *Aerodynamics of Road Vehicles* (4th ed., 1998).
