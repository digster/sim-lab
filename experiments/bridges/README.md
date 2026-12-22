# Bridge Engineering

A river 30 m wide, a bridge, and heavier and heavier traffic. See what each
member is asked to do, find the one that goes first, and watch what happens
to the rest.

## The problem

A plank over a ditch **bends**: its top is squeezed, its underside stretched,
and the middle of its thickness loafs. A **truss** leaves the loafing part
out. Its members meet at joints and only ever get pulled or pushed along
their length, which is what steel is best at. Three questions decide a
design:

- **Does it hold its shape?** Pin four bars into a square and it folds; pin
  three into a triangle and it cannot. A truss is triangles all the way.
- **What does each member carry?** The road's side of a simple truss is
  pulled, the far side pushed, and the diagonals pass the load along to the
  banks, some pulled and some pushed.
- **What can each member take?** Pulled, its area times the steel's strength.
  Pushed, it may **buckle** sideways long before that: Euler's load
  `π² E I / L²` falls with the square of its length. Slender struts are why
  bridges fall.

## The algorithms

| Algorithm | Asks | How |
|-----------|------|-----|
| [Forces at Rest](statics/README.md) | What does every member carry with the lorry *here*? | Equilibrium by the stiffness method, solved afresh every frame |
| [Bridge in Motion](dynamics/README.md) | What happens when it moves, shakes and breaks? | Joints as masses, members as springs, 8,000 steps a second |
| [Shape Annealing](annealing/README.md) | What shape would need the least steel? | Random changes, kept or refused by a cooling temperature |

The first two share the ready-made designs ([`shared/bridge.ts`](shared/bridge.ts)),
the vehicles ([`shared/traffic.ts`](shared/traffic.ts)) and the building
tools. The hardest-worked member, as a percentage of what breaks it, with
members of 40 cm² of steel:

| Bridge | Steel | Car 1.5 t | Van 3.5 t | Lorry 16 t | Tipper 32 t | Artic 44 t | Crane 72 t | Tank 105 t |
|--------|-------|-----|-----|------|------|------|------|------|
| Warren truss | 3.9 t | 19 | 24 | 51 | 83 | 95 | **163** | **211** |
| Pratt truss | 4.1 t | 17 | 21 | 44 | 71 | 82 | **140** | **181** |
| Arch | 5.2 t | 6 | 8 | 23 | 39 | 40 | 76 | 93 |
| Cable-stayed | 6.8 t | 4 | 6 | 20 | 31 | 34 | 59 | 76 |
| Ladder, welded | 5.8 t | **153** | **184** | **368** | **600** | **716** | **1157** | **1544** |

(At rest, at the worst place on the way across. Over 100 it breaks.)

## Building

Drag from a joint to another, or to open air, to add a member; hold C for a
cable. Shift-click takes a member away. Joints put in the banks are held by
the rock. R brings the design back.

## What to look for

- **Colours that change.** Diagonals near the middle of the truss go from
  pulled to pushed as the lorry passes over them. They have to be ready for
  both.
- **Triangles.** *A ladder with pinned joints* falls at once under its own
  weight. Welded, it stands by bending, and needs far more steel than a
  truss to carry a car.
- **Cascades.** With *Thin steel*, the first member to go is nearly always a
  strut in the top chord. In a simple truss there is no second way for the
  load, and everything goes. Add a few spare diagonals and see it survive.

## Further reading

- J. E. Gordon, *Structures: Or Why Things Don't Fall Down* (1978).
- Mario Salvadori, *Why Buildings Stand Up* (1980).
- Henry Petroski, *To Engineer Is Human* (1985), on learning from failures.
- National Transportation Safety Board, "Collapse of I-35W Highway Bridge,
  Minneapolis" (2008): one thin gusset plate and a truss with no spare path.
