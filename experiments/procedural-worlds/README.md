# Procedural Worlds

Pictures, flats, houses and cities that nobody drew, made by rule.

## The problem

A world to walk about in needs a great many things, all different and all sensible: ten
thousand houses, each with its rooms, each room with its chairs. Nobody can make them by hand.
But "different" and "sensible" pull against each other. Throwing dice gives difference without
sense; copying gives sense without difference.

What helps is to say what *sensible* means, as rules, and to let chance decide everything the
rules leave open. There are two ways of doing it, and both are here:

- **Constraints**: say what must be true of the result, and search for something of which it is.
- **Grammars**: say how to go from the whole to its parts, so that whatever comes out is right by
  the way it was made.

## The algorithms

| Algorithm | Makes | Rules say | Can it fail? |
|-----------|-------|-----------|--------------|
| [Wave Function Collapse](wave-function-collapse/README.md) | A picture | Every patch must be one from the sample | Yes: then it starts over |
| [Furnished Flat](interiors/README.md) | A plan and its furniture | What a plan needs; what may not be in the way | Yes: then it steps back |
| [Shape Grammar](shape-grammar/README.md) | A building | A box of this kind is cut into boxes of those | No |
| [A City by Cutting](city/README.md) | A thousand buildings | Land too large is cut in two | No |

## What to look for

- **Search or build.** The first two think, back out and try again, and one can ask them for
  something ("a wood *here*"). The last two never look back, and one cannot.
- **How much is said.** The sample of a dozen squares by a dozen says it all for the picture. The
  house takes some thirty rules and five sets of measures.
- **Chance has its place.** Ask each for another. The style stays; everything else changes.

## Further reading

- Noor Shaker, Julian Togelius and Mark Nelson, *Procedural Content Generation in Games* (2016):
  <https://www.pcgbook.com>.
- George Stiny and James Gips, "Shape Grammars and the Generative Specification of Painting and
  Sculpture", IFIP Congress (1971).
- Christopher Alexander, Sara Ishikawa and Murray Silverstein, *A Pattern Language* (1977).
