# Murmuration (3D)

A flock of starlings at dusk, by three rules and a falcon.

## The idea

Craig Reynolds called his birds *boids*. Each looks at its neighbours and

1. **keeps apart** from any that are too close,
2. **flies alike**: turns towards the way they are going,
3. **stays together**: turns towards the middle of them.

But who is a neighbour? Reynolds took everyone within some distance. In 2008 a team
in Rome photographed starlings from two roofs at once, worked out where every bird
was, and found something else: each goes by its nearest **six or seven**, however far
they are. The difference shows when the flock is stretched. By distance, a bird whose
neighbours have moved off has none, and is lost. By number it always has seven.

## How it works

[`flock.ts`](flock.ts):

- **Neighbours** are found through cells 5 m wide, searched outwards ring by ring until
  nothing nearer can be left.
- **The three rules** are added up as one acceleration, cut to the hardest turn a bird
  can make. Half the birds decide each step.
- **Speed** drifts back to what they like; they would rather fly level, and they do not
  leave the roost's neighbourhood or land.
- **The falcon** circles, stoops through the middle of the flock at twice their speed,
  and climbs again. Birds within 13 m make away from it.

Each bird banks into its turns, beats its wings harder as it climbs, and is drawn
darker the closer its neighbours are.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Each goes by, How many nearest, How near is near | Who counts as a neighbour |
| Keep apart, Fly alike, Stay together | Weights of the rules |
| Speed, Hardest turn | |
| A falcon | |

## What to look for

1,500 birds, half a minute of falcon (three stoops):

| Each goes by | Fly one way before | Groups after | In the largest |
|---|---:|---:|---:|
| Its nearest 7 | 96% | **3** | 95% |
| Everyone within 5 m | 100% | 8 | 97% |
| Everyone within 3 m | 99% | **48** | 79% |

- **Dark waves** run through the flock as it turns: birds that are briefly closer.
- **It heals.** A stoop tears a hole and sometimes tears the flock in two; watch the blue
  line drop and climb back.
- **Midges**: without *Fly alike* they hang in a cloud and go nowhere much.
- **With two neighbours** there are pairs and strings, but no flock.

## Limits

- Real birds cannot see behind themselves; these can.
- No air: they do not save effort by flying in each other's wash.

## References

- Craig Reynolds, "Flocks, Herds, and Schools: A Distributed Behavioral Model",
  SIGGRAPH (1987).
- Michele Ballerini et al., "Interaction ruling animal collective behavior depends on
  topological rather than metric distance", Proceedings of the National Academy of
  Sciences 105 (2008).
