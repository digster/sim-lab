# Physarum Transport Networks

The slime mould *Physarum polycephalum* finds short networks between food
sources; in a famous experiment it rebuilt something like the Tokyo rail
network. Jeff Jones (2010) reproduced the behaviour with simple agents
that follow a chemical trail they themselves lay down. A TypeScript sketch;
click and hold to put food down.

## The idea

Each agent has a position and a heading, and senses the trail at three
points ahead of it: straight on, and turned left and right by the
*sensor angle*, at the *sensor distance*. Every step it:

1. **turns** towards the strongest of the three readings, by the *turn
   angle* (randomly left or right when both sides beat the front);
2. **moves** one cell forward;
3. **deposits** trail where it lands.

Then the trail map **diffuses** (a 3×3 average) and **decays**.

Agents follow trail and make more of it where they go: positive feedback
that reinforces popular paths. Decay prunes the paths nobody uses. The
balance between the two gives a network of strands that merge, branch,
shorten and reroute. Nothing in the rule mentions a network.

## How it works

- [`swarm.ts`](swarm.ts): the `Swarm` class holds the agents in typed
  arrays (position and heading per agent) and the trail map. `step` runs
  the sense-turn-move-deposit loop for every agent, then `diffuse`
  (blur and decay, swapping two buffers). The map wraps around: with walls,
  agents pile up against them. `feed` adds trail in a disc.
- [`main.ts`](main.ts): the sketch (see `docs/web-runtime.md`). It builds a
  swarm at one cell per two device pixels, rebuilds it when the agent
  count, the start or the pane's size changes, feeds the pointer in while
  pressed, and maps the trail to colour (dark through the chosen colour to
  white) on a small image scaled up with smoothing. It is TypeScript: the
  app strips the types when it serves the files.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Agents (thousands) | More agents, denser and brighter networks (and slower) |
| Sensor angle | How widely agents look: wider makes tighter turns and smaller loops |
| Sensor distance | How far ahead they look: farther makes larger, smoother networks |
| Turn angle | How sharply they turn towards the trail |
| Trail decay | How fast unused trail fades: higher prunes more |
| Start | Random, a disc facing outwards, or a ring facing inwards |
| Colour | Of the trail |

## What to look for

- **Coarsening.** At first a fine mesh forms everywhere; over time small
  loops close and strands merge into fewer, stronger paths.
- **Food.** Hold the pointer in two places: the network reorganises to
  connect them.
- **Presets** move through Jones's parameter space: networks, wiggly
  strands, cell-like patterns, rings.

## Limits

- CPU and JavaScript: tens of thousands of agents at interactive rates. GPU
  implementations run millions, which gives finer networks.
- One species; multiple species that avoid each other's trails make
  competing networks.

## References

- Jeff Jones, "Characteristics of Pattern Formation and Evolution in
  Approximations of Physarum Transport Networks", *Artificial Life* (2010).
- Atsushi Tero et al., "Rules for Biologically Inspired Adaptive Network
  Design", *Science* (2010): the Tokyo rail experiment.
- Sage Jenson, [*Physarum*](https://cargocollective.com/sagejenson/physarum) (2019): the model as art.
