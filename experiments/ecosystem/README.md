# Artificial Ecosystem

Plants, grazers and hunters. How many of each will there be next year, and
what will they have become?

## The problem

In the 1920s the fur traders' books showed hares and lynx rising and falling
together, over and over, and Italian fishmongers sold more sharks after a war in
which nobody fished. Alfred Lotka and Vito Volterra each wrote down why it might
be: prey feed predators, predators eat prey, and the two chase each other round.

That is a start. Real animals run out of room, eat only so fast, live in places,
and are not all alike. Each of these changes what happens: some calm the chase,
some drive it wild. And the last is the deepest, for if they are not alike and
take after their parents, the eaten and the eaters both *change*.

## The algorithms

| Algorithm | An animal is | What is added |
|-----------|--------------|---------------|
| [Eaters and Eaten](equations/README.md) | Part of a number | Limits to growth, full stomachs, a third level |
| [Waves of Pursuit](waves/README.md) | Part of a number at a place | Space, and wandering about |
| [Evolving World](evolution/README.md) | An animal, with energy, eyes and parents | Chance, and inheritance |

## What to look for

- **The predators' wave comes a quarter of a turn behind the prey's**, in every
  one of the three. Prey peak; then predators do; then prey are gone; then
  predators are.
- **More food can mean disaster.** Make the pasture richer in the first, and the
  swings grow until a fraction of an animal is left between them. In the evolving
  world let hunters use 75% of a catch instead of 60, and they eat themselves out
  of a living.
- **Space saves.** Where one number would go through nearly nothing, a plain has
  always some corner that the wave has not reached.

## Further reading

- Vito Volterra, "Fluctuations in the Abundance of a Species considered
  Mathematically", Nature 118 (1926).
- James Murray, *Mathematical Biology* (3rd ed., 2002).
- Charles Elton, *Animal Ecology* (1927).
