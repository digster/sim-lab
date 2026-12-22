# Cut and Torn

A mesh that can come apart.

## The idea

Cloth is a mesh, and a tear is a change of the mesh. What exactly has to change?

Not the edges: take one away and there is a hole, and cloth has vanished. Cut *through a corner* instead. Take the triangles round it, and see which lie on this side of the tear and which on that. Make a **second corner** in the same place, and give it the triangles of the
far side. Nothing has moved, nothing is lost, and nothing holds the two sides together there any more.

- **Tearing**: after every frame, look for edges stretched by more than the cloth can bear. At one end of the worst, split it square to the pull.
- **Cutting**: a stroke of the pointer sweeps a plane from your eye. Split the corners beside it along that plane.

## Why tears run

A nick is weak not because cloth is missing, but because of what its end has to bear. Threads that were cut carry nothing now, and their share goes to the next one, at the nick's tip. That one gives way, and passes on more still. *How stretched* shows it: the tip is red while everything else is calm.

## How it works

In [`fabric.ts`](../shared/fabric.ts):

- `split` divides the triangles round one corner by a plane. `tear` finds where and which way, the worst places first, at most twelve a frame.
- `free` parts pieces that hang together by a single corner. A point holds nothing.
- `link` works out edges, folds and weights anew. How long an edge should be is measured on the **flat** cloth, where every corner still knows its place; so it can be asked at any time.
- `cut` is for the pointer.

## Parameters and controls

| | |
|---|---|
| Scene | A curtain on rings; a sheet in a frame and a ball; a sheet with a nick, pulled apart |
| The pointer | Cuts, or pulls. With Shift, or beside the cloth, it turns the view |
| Tears when longer by | |
| Wind | |
| Show | The cloth, or how stretched it is |

## What to look for

- **Pulled apart**: first nothing, then all at once. The tear runs from the nick to the other edge within a few frames.
- **A ball through it**, at 7 m a second. Corners that give way:

  | Tears when longer by | 15% | 30% | 60% | 100% | 150% |
  |---|---:|---:|---:|---:|---:|
  | Corners | 353 | 208 | 50 | 61 | 19 |

  Weak cloth is shredded; tough cloth gets one clean hole, or takes the ball along.
- **Cut the curtain** nearly through, from below, and leave it hanging by a few threads. Then add wind.

## Limits

- Tears follow the mesh, so they are jagged. Nicer ones cut the triangles themselves.
- There is room for three times the corners the cloth began with. After that it holds for ever.
- Cloth is torn by stretch alone. Woven cloth tears along its threads.

## References

- Demetri Terzopoulos and Kurt Fleischer, "Modeling Inelastic Deformation: Viscoelasticity, Plasticity, Fracture", SIGGRAPH (1988).
- Matthias Müller and others, "Position Based Dynamics", Journal of Visual Communication and Image Representation 18 (2007), section 4.
- Alan Griffith, "The Phenomena of Rupture and Flow in Solids", Philosophical Transactions of the Royal Society A 221 (1921): why cracks run.
