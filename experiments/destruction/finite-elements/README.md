# Finite Elements

The panel as an elastic solid: thousands of tetrahedra, each working out its
own strain and stress, and a mesh that splits where the pull is too much.

## The idea

Instead of deciding beforehand what the parts are, treat the panel as a
continuous material. Divide it into tetrahedra; inside each the stretch is
uniform and can be read off its four corners. **Hooke's law** turns stretch
into stress, stress pulls on the corners, the corners move. Then look at
the stress itself: where its largest pull passes the strength of the
material, open the mesh across that pull (O'Brien and Hodgins, 1999).

## How it works

In [`model.ts`](model.ts), about 2,000 tetrahedra, every step:

1. **Strain.** `F = D_s D_m⁻¹` (the element's edges now, times the inverse
   of its edges at rest), then the Green strain `E = ½ (FᵀF − I)`. `FᵀF` does
   not change when the element turns, so a tumbling shard is under no
   stress. (A test turns the whole panel by 40° and finds no force.)
2. **Stress.** `S = λ tr(E) I + 2 μ E`, plus a stiffer fibre along x for
   wood, and a little of the strain's rate for damping.
3. **Force.** The corners get the columns of `−V F S D_m⁻ᵀ`.
4. **Crack.** Each node averages the Cauchy stress of the elements round it.
   If the largest principal stress (found in closed form, `largest`) passes
   the strength, the node splits: elements ahead of the plane across that
   pull get a copy of it, those behind keep it. Any node left joining
   elements that no longer share a face is split too, so nothing hangs by a
   point.
5. **Steel** ties the two halves of a split node on a bar's line together
   with a spring that yields and finally snaps.

An element squeezed below a quarter of its volume is crushed and removed, as
engineering codes do.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Panel, Ball speed, Ball mass, Held, Slow motion | As in the other algorithms |
| Elements across | The mesh: 24 gives 2,040 tetrahedra |
| Strength | Times the material's own |
| Colour by | The material, or each element's pull over its strength |

## What to look for

- **The wave**, coloured by stress: a ring spreads from the ball, reaches the
  frame and comes back doubled, which is why glass also cracks at its rim.
- **Triangular shards.** Pieces are made of whole elements, so close up they
  show the mesh. *Elements across* at 36 hides it better, with more than
  twice the elements to work through.
- **Wood** opens along the grain in the middle and at the frame, where it
  bends most.

## Limits

- Cracks follow the mesh. O'Brien and Hodgins cut through the elements, and
  later methods (the extended finite element method, phase fields) free the
  crack from the mesh altogether.
- One layer of simple tetrahedra is too stiff in bending.
- Loose pieces hit the ball and the floor but not each other.
- Refining the mesh makes the same material weaker, because stress at a
  crack's tip has no limit in theory and a finer mesh sees more of it. A
  proper cure needs a fracture energy, not only a strength.

## References

- James O'Brien and Jessica Hodgins, "Graphical Modeling and Animation of
  Brittle Fracture", SIGGRAPH (1999).
- Eftychios Sifakis and Jernej Barbič, "FEM Simulation of 3D Deformable
  Solids", SIGGRAPH course (2012).
- Oliver Smith, "Eigenvalues of a symmetric 3 × 3 matrix", Communications of
  the ACM 4 (1961).
