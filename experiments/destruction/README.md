# Destruction and Fracture

A ball fired through a panel of glass, concrete, wood or reinforced
concrete, in slow motion, broken three ways: pieces cut beforehand, bonds
that snap, and elements that split. Click the panel to fire at that point,
drag to orbit, R to start over.

## The problem

A thing breaks when the pull inside it passes what the material can take,
and the crack that opens throws its load on whatever is next to it, so
cracks run. Three questions separate the ways of simulating that:

- **Where can it crack?** Real cracks go anywhere. A simulation has to
  choose: along cuts made in advance, along the edges between cells, or
  along the edges of a mesh.
- **What decides that it does?** An energy budget, a force in a bond, or
  the stress in the material.
- **What moves afterwards?** Rigid pieces are cheap; pieces that still bend
  carry on cracking when they land.

Materials differ in more than strength. **Glass** and **concrete** are
brittle: they stretch a fraction of a per cent, then go. **Wood** is many
times stronger along its grain than across it, so it splits into splinters.
**Steel bars** in concrete stretch a hundred times further than concrete
does before they snap, so a cracked wall hangs together.

Everything here is **softened**: sound crosses real glass at 5 km/s and this
glass at 260 m/s, so a step can be 20 to 80 microseconds instead of one.
Densities are real; strengths are set relative to the softened stiffness
([`shared/materials.ts`](shared/materials.ts)).

## The algorithms

| Algorithm | Cracks run | Decided by | Pieces | Cost of a step |
|-----------|-----------|------------|--------|----------------|
| [Pre-Cut Voronoi](voronoi/README.md) | Along cuts made before the hit | The ball's energy, spent outwards from the hit | Rigid | 0.4–1.3 ms, 4,000 steps a second |
| [Breakable Bonds](bonds/README.md) | Between cells | Stress in the bond between two cells | Rigid cells, bonded in clumps | 0.5–2.3 ms, 14,000–22,000 steps a second |
| [Finite Elements](finite-elements/README.md) | Along the mesh's edges | Stress in the material at each node | Elastic, down to one element | 0.3–0.7 ms, 27,000–53,000 steps a second |

Measured 0.12 s after firing at the panel's middle, held all round (times in
Node on a cloud machine):

| Panel, ball | | Pre-Cut Voronoi | Breakable Bonds | Finite Elements |
|---|---|---|---|---|
| Glass, 8 kg at 25 m/s | ball leaves at | 6.4 m/s | 18.0 m/s | 16.4 m/s |
| | new crack | 0.58 m² | 0.79 m² | 0.78 m² |
| Concrete, 40 kg at 30 m/s | ball leaves at | 4.9 m/s | 11.2 m/s | 1.3 m/s |
| | new crack | 2.42 m² | 1.73 m² | 3.78 m² |
| Wood, 12 kg at 25 m/s | ball leaves at | stopped | 18.5 m/s | 6.9 m/s |
| | new crack | 2.01 m² | 3.86 m² | 2.50 m² |
| Reinforced concrete, 40 kg at 30 m/s | ball leaves at | stopped | stopped | 1.5 m/s |
| | new crack | 2.42 m² | 4.93 m² | 4.28 m² |

They do not agree, and should not be expected to: the first is told how much
crack to make, and the other two depend on the size of their cells and
elements.

The three share the panel, the ball, the camera and the slow clock
([`shared/sketch.ts`](shared/sketch.ts)); the first two also share the cells
([`shared/cells.ts`](shared/cells.ts)) and the rigid pieces
([`shared/pieces.ts`](shared/pieces.ts)).

## What to look for

- **The wave.** *Colour by: Stress* in the second and third: the hit sends a
  ring of stress outwards, it reflects at the frame, and glass often cracks
  at the frame before the ball is through.
- **Splinters.** *Plank across the grain*: long pieces that split along the
  grain and hold together across it.
- **Steel.** *Concrete wall* against *Reinforced wall*: the same concrete
  cracks more with bars in it (the bars pull on the pieces round the hole),
  and the ball is stopped instead of going through.
- **Made to order.** Pre-Cut Voronoi with *Cuts made: Evenly* and then
  *Around the hit*. The physics is the same; only the drawing changed.
- **Too slow to break it.** At 3 m/s concrete throws the ball back.

## Further reading

- James O'Brien and Jessica Hodgins, "Graphical Modeling and Animation of
  Brittle Fracture", SIGGRAPH (1999).
- David Potyondy and Peter Cundall, "A bonded-particle model for rock",
  International Journal of Rock Mechanics and Mining Sciences 41 (2004).
- Matthias Müller, Nuttapong Chentanez and Tae-Yong Kim, "Real Time Dynamic
  Fracture with Volumetric Approximate Convex Decompositions", SIGGRAPH
  (2013).
- Alan Griffith, "The Phenomena of Rupture and Flow in Solids",
  Philosophical Transactions of the Royal Society A 221 (1921).
