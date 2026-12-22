# Evolving World

Thousands of animals with energy to earn and spend. Nobody tells them what to
become.

## The idea

Every animal keeps a budget. Being alive costs something, moving costs more (by
the square of speed, and by size), and so does having eyes that see far. Eating
earns. When it has saved enough it splits its savings with a child; when it has
nothing left it dies. That is all the biology there is.

A child has its parent's four traits, each changed by a few per cent at random:

- **Size**: a big animal lives cheaper for its weight (**Kleiber's law**), bites
  more, and is harder to bring down, but costs more to move and to raise.
- **Speed**: the top one, for fleeing and chasing. Grazing is done at a stroll.
- **Sight**: how far it sees food and enemies.
- **Thrift**: how much it saves up, for its size, before it has a child. Low
  means many children, early and poor.

No line in the program says that being fast is good. If the fast leave more
children, there will be more of the fast.

## How it works

[`world.ts`](world.ts), one `step` a tick:

- **Plants** grow back from their roots towards what the soil can bear.
- **Grazers** look round every fourth tick. A hunter on the hunt within sight:
  away from it. If not, the best of a few places they happen to look at.
- **Hunters**, if hungry, make for the nearest grazer in sight. Close enough,
  they bring it down with a chance that depends on both their sizes, and then
  have to digest.
- Animals find each other through an index of 8 × 8 squares; the world has no
  edges.

## Parameters and controls

| | |
|---|---|
| Plants grow | How rich the world is |
| Hunters can use | How much of a catch feeds them: the lever for collapse |
| Children differ by | 0 stops evolution |
| Uneven soil, Seasons | |
| Newcomers arrive | A few, some time after a kind has died out |
| Colour animals by | A trait, or **family**: a hue handed down, drifting slowly |
| Brush | Rain, fire, or animals |

## What to look for

Two worlds, 45,000 ticks each (some 250 generations of grazers), 60% used:

| | Start | World 2 | World 5 |
|---|---:|---:|---:|
| Grazers' speed | 0.35 | up to 1.21 | up to 0.97 |
| Hunters' speed | 0.40 | 0.81, then 0.65 | 0.93, then 0.57 |
| Grazers' sight | 5 | 1.2 | 1.1 |
| Grazers' thrift | 2.6 | 1.35 | 1.4 |
| Hunters' thrift | 3 | 5.0 | 4.2 |

- **An arms race.** Speed doubles on both sides within 10,000 ticks and neither
  gains: about as many are caught as before. (Biologists call it the *Red Queen*,
  after the one who has to run to stay in place.) Then hunters give up the race
  and take the slow, the weak and the many.
- **Live fast, die young.** With hunters about, saving is pointless, and the
  grazers' thrift falls to almost the least there can be. Take the hunters away
  (*No hunters can live*) and watch what speed and sight do.
- **Blind and quick.** Grazers give up their eyes: there are so many hunters that
  seeing one far away is seldom news.
- **Collapse.** With 75% used, hunters boom, eat nearly every grazer, and starve,
  again and again. Sometimes no grazer is left.
- **Families.** At the start every hue is there. After 9,000 ticks and 44
  generations nine grazers in ten have one of two neighbouring hues: they are all
  cousins, though no hue is better than another. That is *drift*.

## Limits

- One parent each, no mating, no learning, no young to look after.
- The costs were chosen so that a world lasts; with others it often does not,
  which is a finding in itself. Before roots were made impossible to eat, grazers
  ate the world bare and died out nearly every time.
- There can be at most 6,000 grazers and 1,500 hunters.

## References

- Max Kleiber, "Body size and metabolism", Hilgardia 6 (1932).
- Leigh Van Valen, "A new evolutionary law", Evolutionary Theory 1 (1973): the Red
  Queen.
- Larry Yaeger, "Computational Genetics, Physiology, Metabolism, Neural Systems,
  Learning, Vision, and Behavior or PolyWorld", Artificial Life III (1994).
