# Cloth on Cloth

Wring a towel, and it gets thick. Why should it?

## The idea

A simulated cloth knows its neighbours: each corner is tied to those beside it. It knows nothing of the corner that is two metres off along the cloth and *right here*, because the cloth is folded. The two pass through each other.

So each corner has to look round. But 1,800 corners make 1.6 million pairs, and nearly all are far apart. Sort them into the cells of a **grid** first, each as large as the distance of interest. Whoever is near is in the same cell or in one next to it.

Then, in every small step, each pair nearer than the cloth is **thick** is pushed apart to that distance.

Two things make that sound:

- **Never faster than thickness.** Were a corner to move further in a small step than the cloth is thick, it could be on the other side before anyone looks. So its speed is limited.
- **Those that lie near each other on the flat cloth** may stay as near as they are there. Otherwise the cloth would push itself apart.

## How it works

In [`fabric.ts`](../shared/fabric.ts):

- `meet` sorts the corners into cells and lists the pairs that might touch soon. It asks only half of the neighbouring cells, since the other half ask back. Done anew every five small steps.
- `part` goes through that list in each of the fourteen small steps of a frame. Pairs that touch are also slowed against each other: friction.
- [`crossings.ts`](crossings.ts) is the judge. It counts edges that pierce a triangle, and changes nothing.

A ball that spins carries the cloth on it round, by friction; see `rest`.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scene | A ribbon let down, a towel wrung, a sheet on a ball that begins to spin |
| Cloth meets itself | |
| Thickness | |
| Friction | Between cloth and cloth, and cloth and things |
| Stiffness against folding | |
| Pull at the cloth | With the pointer |

## What to look for

| Ribbon, corners 2.1 cm apart; thickness | Edges through cloth, at the end | Work a frame |
|---|---:|---:|
| Not looking | 857 | 3 ms |
| 0.6 cm | 387 | 4 ms |
| 1.2 cm | 563 | 5 ms |
| 1.8 cm | 20 | 5 ms |
| 2.4 cm | 0 | 6 ms |

- **Thicker than the mesh is wide.** Only corners look out for each other, not the cloth between them. If they stand further apart than they push, a corner slips through between four others, and is then held on the wrong side. That is why a little
  thickness can be worse than hardly any.
- **The ribbon** folds left and right by itself, each fold a little shorter than the last. Honey does the same.
- **The towel** thickens in the middle, and shortens; let go of it in your mind and it would unwind.
- **A slippery ball**: with little friction the cloth slides off as soon as it turns.

## Limits

- Real thin cloth would need a very fine mesh, or to test triangles against edges, as Bridson does. That costs ten times as much.
- Friction is no measured coefficient. How well a ball holds the cloth depends on how fine the mesh is, too.
- Once through, always through: nothing here notices that a corner is on the wrong side.
- Wrung hard enough the towel gives way after all: some hundred edges, of 5,000.

## References

- Robert Bridson, Ronald Fedkiw and John Anderson, "Robust Treatment of Collisions, Contact and Friction for Cloth Animation", SIGGRAPH (2002).
- Matthias Müller, "Ten Minute Physics", number 15 (2022), <https://matthias-research.github.io/pages/tenMinutePhysics/>: this method.
- Matthias Teschner and others, "Optimized Spatial Hashing for Collision Detection of Deformable Objects", VMV (2003).
