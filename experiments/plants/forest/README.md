# Forest

Sixty-four metres square of wood, tree by tree, over centuries.

## The idea

For a tree in a wood, what matters is what is **above** it. Each here has a stem and a crown, and
gets the light that the crowns above it let through: every layer of leaves takes its share, so
light falls off quickly with depth (Beer and Lambert's law). It thickens by that light, seeds
the ground, and dies: of age, in a storm, or, by far most often, because for some years it has
hardly grown.

Three kinds, with three ways of living:

| | Needs to start | In full light | In deep shade | Lives |
|---|---|---|---|---|
| **Birch** | A bright place | Quick | Starves | 110 years |
| **Pine** | Some light | Fairly quick, and tall | Starves | 260 |
| **Beech** | Hardly any | Slow | Waits, for decades | 320 |

From bare ground they take turns. This is **succession**, and nobody has told them the order.

## How it works

[`stand.ts`](stand.ts), a year at a time: `light` adds up the leaves overhead; `answer` turns it into
growth by two curves, one for sun-lovers and one for shade-bearers; `grow` thickens, kills and
sows. The world is closed over its edges. Models of this sort are called *gap models*, since the
falling of one big tree is what gives the next generation its chance.

## Parameters and controls

| | |
|---|---|
| Begins as | Bare ground, or 2,000 seedlings of one kind in rows (and no others) |
| A storm every so many years | Each tears one gap |
| A felled gap's radius | |
| Shift-click | Fell a gap yourself |

## What to look for

From bare ground, stems' cross-section in m² to the hectare (birch, pine, beech):

| Year | Left alone | A storm somewhere every four years |
|---:|---|---|
| 40 | 10, 5, 3 | 9, 3, 2 |
| 80 | 18, 18, 15 | 18, 6, 7 |
| 200 | 1, 16, **48** | 11, 11, 15 |
| 400 | 0, 10, **62** | 12, 8, 15 |

- **Storms keep a wood mixed.** Without them beech shades the rest out. With them there is always a
  bright place somewhere for a birch.
- **Under old beech it is empty**, but for young beech.
- **Yoda's law.** Plant a field all at once and, once the crowns meet, it thins itself. On scales of
  tens, the average tree's weight against the number of trees runs down a line of slope −3/2. It was
  found in 1963 in fields of buckwheat and holds for many plants. Here pine gives −1.36 and beech
  −1.80.
- **Gaps heal in from the sides** at first, and then a crowd of birch comes up in the middle.

## Limits

- No soil, water, deer or disease; the same weather each year.
- A crown is a ball on a stick, and does not lean into the light.

## References

- Daniel Botkin, James Janak and James Wallis, "Some Ecological Consequences of a Computer Model of
  Forest Growth", Journal of Ecology 60 (1972).
- Herman Shugart, *A Theory of Forest Dynamics* (1984).
- Kyoji Yoda, Tatuo Kira, Husato Ogawa and Kazuo Hozumi, "Self-thinning in overcrowded pure stands
  under cultivated and natural conditions", Journal of Biology, Osaka City University 14 (1963).
