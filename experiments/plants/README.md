# Procedural Plants

How does a tree know what shape to be?

## The problem

An oak in a field is round, an oak in a wood is a pole with a tuft on top, and they
may be sisters. No plan of the finished tree is written down anywhere. There is a way
of branching, which a species has and keeps; and there is everything that happens to
it: which buds stood in the light, what grew next to it, which branch came down.

People who want trees for films and games need thousands, all alike and no two the
same, and have tried from both ends: from the inside, by writing down how a species
branches, and from the outside, by letting space and light decide.

## The algorithms

| Algorithm | What is given | What comes out by itself |
|-----------|---------------|--------------------------|
| [L-Systems](l-systems/README.md) | A few rewriting rules | The whole plant, exactly as the rules say |
| [Space Colonisation](space-colonisation/README.md) | The outline of the crown | Where it branches, and how the twigs are spaced |
| [Reaching for Light](light/README.md) | How buds and sap behave | The outline too, and how neighbours share the light |
| [Forest](forest/README.md) | What three species need | Which grows where and when, over centuries |

Read downwards, less is said and more is found. They stand on one stage
([`shared/stage.ts`](shared/stage.ts)): wood as rods, leaves as folded blades.

## What to look for

- **Say the shape, or say the reason.** To make an L-system tree lean away from a wall you
  would write a rule about walls. A tree that reaches for light does it unasked.
- **Leonardo's rule.** He noted that all a tree's branches at any height, put together, are
  as thick as its trunk. The last three use it; the first makes each branch thinner by a
  fixed share.
- **Competition** inside a tree, for sap, looks much like competition between trees, for
  light: most of what is started does not live.

## Further reading

- Przemyslaw Prusinkiewicz and Aristid Lindenmayer, *The Algorithmic Beauty of Plants*
  (1990): <http://algorithmicbotany.org/papers/#abop>.
- Oliver Deussen and Bernd Lintermann, *Digital Design of Nature* (2005).
- Francis Hallé, Roelof Oldeman and Philip Tomlinson, *Tropical Trees and Forests: An
  Architectural Analysis* (1978).
