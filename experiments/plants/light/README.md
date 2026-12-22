# Reaching for Light

Trees with no plan. Buds look for light, sap goes where it has been earned, and branches
that do not pay are dropped.

## The idea

Each year goes like this:

1. **Shade.** Every leafy twig throws a shadow, a pyramid opening downwards.
2. **Light.** Every bud finds out how much light it stands in. The sums run down the branches
   to the root, so that each branch knows what all of it has gathered.
3. **Sap.** The root sends up as much as was gathered. At each fork it is **shared**: in
   proportion to what each side gathered, and with a bias `λ` for the main shoot. Over a half,
   the leader wins and the tree is pointed; under it, side branches do and it is wide.
4. **Growth.** A bud with enough sap puts out as many pieces as it has units. The shoot goes
   part straight on, part towards the light, part up (or down).
5. **Thrift.** A branch that gathers too little for its wood is dropped.

Small early luck grows: a branch in the light gets more sap, grows further into the light, and
shades the rest. That is how the trunk is found, too.

## How it works

[`trees.ts`](trees.ts): `shade` fills a 72³ grid of shadow, `grow` does the five steps, `shoot`
adds pieces. All the trees of a garden share one grid, so competing with a neighbour and with
oneself are the same thing.

## Parameters and controls

| | |
|---|---|
| Habit | Five sets of numbers |
| Trees, Between them, A wall | What takes the light |
| Favour the main shoot by | Moves `λ` |
| Pull of the light, Up or down | |
| Colour | By light, by sap, or by tree |
| Shift-click | Saws a branch off. The stump may sprout |

## What to look for

- **Bare inside, leafy outside.** Colour by light: twigs inside the crown stood in the dark and
  were dropped. In 24 years an oak drops half as much wood as it has.
- **Three in a row**: they lean apart and leave a gap between them. Two planted 0.8 m apart have
  their crowns 1.2 m apart after twenty years, and gather about a fifth less light each than
  one alone.
- **Beside a wall** the whole tree goes to the other side.
- **Move the bias** by 0.05 either way and grow it again: from bush to spire.
- **Saw the top off** a fir and watch a side branch take over.

## Limits

- Leaves shade alike from all sides; there is no sun moving over the sky.
- Wood has no weight, so branches never sag or break.

## References

- Wojciech Palubicki et al., "Self-organizing tree models for image synthesis", SIGGRAPH (2009).
- Rolf Borchert and Hisao Honda, "Control of development in the bifurcating branch system of
  *Tabebuia rosea*: a computer simulation", Botanical Gazette 145 (1984).
- Radomír Měch and Przemyslaw Prusinkiewicz, "Visual models of plants interacting with their
  environment", SIGGRAPH (1996).
