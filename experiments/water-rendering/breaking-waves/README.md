# Breaking Waves

Swell comes in over a beach, a sandbar, a reef or rocks: it slows, bunches
up, steepens, and breaks into white water that runs up the sand.

## The idea

In water much shallower than a wave is long, the water moves as whole
columns, and a wave's speed depends only on the depth: `c = √(g h)`. Three
things follow, and they are a surfer's whole world:

- **Shoaling.** Coming into shallower water the front slows first, the wave
  behind closes up, and the same energy in less length makes it taller, by
  the fourth root of the depth (Green's law).
- **Refraction.** The end of a crest over deeper water runs ahead, so crests
  swing round to face the shore, and bend round rocks.
- **Breaking.** The crest itself stands in deeper water than the trough in
  front, so it is faster. It catches up, and the front becomes a step: a
  **bore**, a broken wave rolling in.

The **shallow-water equations** say exactly this: water in each column
changes by what flows in and out, and flows from high surface to low.

## How it works

[`shallow.ts`](shallow.ts) keeps 250 × 96 columns, each 60 cm wide: depth and
momentum. A step (about 0.03 s):

1. **Between every two columns** the flow comes from the HLL Riemann solver,
   which asks what two uniform bodies of water would do if a wall between
   them were pulled out. Bores need no special treatment.
2. **The bed** is rebuilt at each side as the higher of the two (Audusse et
   al., 2004), so that still water over any bottom stays exactly still, and
   columns can run dry and flood again.
3. **Slopes** inside columns are limited (minmod), which keeps swell from
   fading on its way in without ringing at bores.
4. Two half-steps (Heun's method), then friction with the sand.
5. **The open edge** lets the swell in and the reflected waves out, by
   treating the two directions of travel apart.
6. **Foam** starts where the surface rises faster than 0.18 of the wave's own
   speed, drifts with the water, and fades.

Tests compare it with still water over an island, Stoker's exact dam break
(1957), Green's law, and count that no water is lost.

[`main.ts`](main.ts) draws it: a steep crest is leaned forward a little,
which the equations cannot do, and drops are torn off where fronts rise
fastest. The shore repeats every 58 m, so it is drawn five times over.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Shore | A plain beach, a sandbar with a gap, a reef with a lagoon, rock stacks ([`shore.ts`](shore.ts)) |
| Swell height, Period | Longer periods carry more water and break harder |
| Angle to the shore | Crests turn to face the beach anyway |
| Sun, Speed of time | |
| Show a cut through the shore | The bed and surface through the middle, heights exaggerated |

Drag to look, click the water to throw some up, R to start again.

## What to look for

- **The sandbar**: waves break on it, reform behind, and break again on the
  beach. In the gap they do not break; water carried in over the bar runs
  back out there, a **rip current** (follow the foam).
- **The cut**: smooth humps become saw teeth, steep in front and gentle
  behind.
- **Behind a rock** the crests bend in from both sides and cross.
- **Swash**: the last thin sheet runs up the sand, stops, and drains back,
  leaving it dark and wet.

## Limits

- One height per place: no tube. A real plunging breaker needs a full fluid
  (see [Fluid Simulation](../../fluid-simulation/README.md)).
- Shallow-water waves all travel at the same speed whatever their length, so
  waves steepen sooner here than real swell does; Boussinesq models add what
  is missing.
- The foam and the lean are for the eye. They do not push the water.

## References

- James Stoker, *Water Waves* (1957).
- Emmanuel Audusse et al., "A Fast and Stable Well-Balanced Scheme with
  Hydrostatic Reconstruction for Shallow Water Flows", SIAM Journal on
  Scientific Computing 25 (2004).
- Andrew Kennedy et al., "Boussinesq Modeling of Wave Transformation,
  Breaking, and Runup", Journal of Waterway, Port, Coastal, and Ocean
  Engineering 126 (2000): the breaking test.
- Nils Thürey, Matthias Müller-Fischer, Simon Schirm and Markus Gross,
  "Real-time Breaking Waves for Shallow Water Simulations", Pacific Graphics
  (2007).
