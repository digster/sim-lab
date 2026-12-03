# Pattern Formation

Spots, stripes, mazes, networks: patterns that nobody draws. Each algorithm
here is a simple *local* rule, applied everywhere at once; the large-scale
pattern emerges from the interactions.

## The problem

How does a leopard get its spots, or a zebrafish its stripes? Alan Turing
(1952) proposed that two chemicals that react and diffuse at different
rates can turn a nearly uniform mixture into a stable pattern: a
short-range *activator* that makes more of itself, and a longer-range
*inhibitor* that suppresses it. Small random bumps grow where activation
wins and are held apart where inhibition does. The same theme, local
self-reinforcement with wider suppression, runs through many systems:
cells counting their neighbours, slime moulds following their own trails,
sand ripples, galaxies.

What makes these systems interesting to simulate is that the rules are
tiny and the outcomes are not predictable from them: change one rate a
little and spots become stripes, or a stable world becomes an explosive
one.

## The algorithms

| Algorithm | Runtime | State | Rule | Shows |
|-----------|---------|-------|------|-------|
| [Gray-Scott](gray-scott/README.md) | GLSL stateful shader | Two concentrations per cell | Reaction-diffusion PDE, Euler steps | Coral, dividing spots, worms, mazes from two rates |
| [Life-like Cellular Automata](life-like/README.md) | WGSL stateful shader | Alive or dead | Birth/survival by neighbour count | Gliders, still lifes, explosive and crystallising worlds |
| [Multi-Scale Turing Patterns](turing-patterns/README.md) | Python program (FFT) | One value per cell | Activator versus inhibitor at several scales | Nested organic structure from noise |
| [Physarum Transport Networks](physarum/README.md) | TypeScript sketch | Agents and a trail map | Sense, turn, move, deposit | Networks that connect, prune and reroute |

## What to look for

- **Parameters as a map.** Gray-Scott's presets sit at different points of
  the (F, k) plane: walk between them slowly and watch spots turn into
  stripes, or patterns die out.
- **Determinism versus chaos.** Life-like rules change the outcome
  completely with one number: *Seeds* explodes, *Maze* crystallises,
  *Life* balances on the edge.
- **Scale.** Multi-Scale Turing Patterns shows what one scale cannot:
  structure inside structure, each scale pinned by the next larger one.
- **Agents versus fields.** Physarum is not a field equation: individual
  agents leave a chemical and follow it. The pattern is the agents' memory.

## Further reading

- Alan Turing, "The Chemical Basis of Morphogenesis", *Philosophical
  Transactions of the Royal Society B* (1952).
- Philip Ball, *The Self-Made Tapestry: Pattern Formation in Nature*
  (1999).
- Karl Sims, [Reaction-Diffusion Tutorial](https://www.karlsims.com/rd.html).
