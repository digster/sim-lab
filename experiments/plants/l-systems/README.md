# L-Systems

A plant is a string of letters, and growing is rewriting.

## The idea

In 1968 the biologist Aristid Lindenmayer wanted to write down how a thread of algae
grows. It has two kinds of cell. A big one divides into a big and a small; a small one
becomes big. In letters: `A → AB`, `B → A`. Start with `A` and apply the rules to **every
letter at once**, again and again: `AB`, `ABA`, `ABAAB`, … The lengths are 2, 3, 5, 8, 13:
Fibonacci's numbers.

To draw plants, read the string as orders to a **turtle** that walks through space:

| | |
|---|---|
| `F` | go forward and leave wood behind |
| `+ - & ^` | turn left, right, down, up |
| `/ \` | roll |
| `[ ]` | remember where you are; go back there |
| `!` `"` | thinner; shorter |
| `L` `K` | a leaf; a flower |

`F → F[+F]F[-F]F` is already a weed: every stalk becomes a stalk with two side stalks, and
so do they.

## How it works

[`grammar.ts`](grammar.ts): `rules` reads them as they are written on the screen; `rewrite`
does one round; `walk` is the turtle. A rule may have several outcomes with chances
(`0.25: F!/A`), so that no two weeds are alike.

To make it *grow* and not jump, every letter knows the round it came in. The newest are drawn
part grown, and an `F` that became two `F`s starts with each half as long.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Plant | Six sets of rules, shown beside the plant |
| Rounds more or fewer | Letters grow by a fixed factor a round: 3 to 4 for the bush |
| Angles wider by, Droop, Unevenness | How the turtle takes its orders |
| Which one | Another throw of the dice |
| Colour by branching | Depth of brackets |

## What to look for

- **The strip along the bottom** is the start of the string itself.
- **A few letters, a whole plant.** The fern is two rules and 25,000 letters after six rounds.
- **It looks like itself.** Any branch is a younger copy of the whole. Real ferns are nearly
  like that; real trees much less.
- **Hilbert's curve** is not a plant. The same machine draws a line that goes through every
  cell of a cube once: 511 steps through 512 cells.

## Limits

- The plant knows nothing of where it is. Branches pass through each other and through the
  ground.
- Finding rules for a plant you have in mind takes patience.

## References

- Aristid Lindenmayer, "Mathematical models for cellular interactions in development",
  Journal of Theoretical Biology 18 (1968).
- Przemyslaw Prusinkiewicz and Aristid Lindenmayer, *The Algorithmic Beauty of Plants* (1990).
  The bush (fig. 1.25), the fern (fig. 1.24f) and the weed (fig. 1.27) are theirs.
