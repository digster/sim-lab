# Watercolour

Water runs over rough paper, takes pigment along, and dries.

## The idea

Three layers lie on top of one another, each a value at every place of the sheet:

- the **water**: how deep, and which way it moves,
- the pigment **afloat** in it,
- the pigment that has **settled** on the paper.

The water flows downhill and slows down in the shallows. Pigment goes with it. All the time some of it settles, more in
the hollows of the paper than on its tops, and some is lifted again. When the water is gone, all that was afloat stays
where it is.

Four things painters know come out of this by themselves:

| What painters call it | Why it happens |
|---|---|
| Hard edge | Water runs outwards to dry paper, which it does not cross, and leaves its pigment there |
| Granulation | Heavy pigments gather in the hollows |
| Bloom | Clean water let into a damp wash pushes the pigment aside, in a ring |
| Glaze | A second wash over a dry one lies on it as a layer of its own |

## How it works

Every step runs, in this order:

1. [`brush.frag`](brush.frag) works out what the brushes do: a few numbers for each, not a picture.
2. [`settle.frag`](settle.frag) lets pigment settle and lifts it.
3. [`carry.frag`](carry.frag) moves the pigment afloat, side by side with the water that carries it, and takes over what was
   settled and lifted.
4. [`wash.frag`](wash.frag) moves the water, soaks it up and dries it.

What crosses from one place to the next is worked out by one function, `crossing` in [`flow.glsl`](flow.glsl), which both
places ask. So what leaves one arrives in the other, exactly.

[`image.frag`](image.frag) turns amounts of pigment into colour: paper, the settled layer over it, and the water with what
is afloat over that.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Begin with | A landscape that paints itself, swatches, or nothing |
| Palette, On the brush | Four paints, or clean water |
| Brush, Paint and Water on the brush | With little water a brush only touches the tops of the paper |
| Roughness of the paper | |
| Drying | |
| Tilt of the board | Water runs down; pigment gathers at the lower edge |

## What to look for

- **Hard edges want time.** How much pigment lies at the rim, compared with the middle of the swatches:

  | Drying | Rim against middle |
  |---|---:|
  | None (it only soaks in) | 2.3 to 5.4 times |
  | Usual | 1.2 to 1.7 times |
  | Four times as fast | 0.6 times: it fades out instead |

- **Granulation by pigment.** In the swatches blue and umber vary by 14% and 13% from place to place, rose by 5%, yellow by 3%.
  On smooth paper all four vary by 2 to 3%.
- **Water let in** at the middle of a damp swatch leaves a ring.
- **Lay yellow over dried blue** and it is green, though nothing has mixed: light passes both layers.

## Limits

- Water moves no more than half a place in a step, so a flood takes its time.
- Paper stays flat; the real thing buckles.
- Pigment numbers are Curtis's for five of the paints. Cobalt blue is an estimate.

## References

- Cassidy Curtis, Sean Anderson, Joshua Seims, Kurt Fleischer and David Salesin, "Computer-Generated Watercolor", SIGGRAPH
  (1997).
- Paul Kubelka and Franz Munk, "Ein Beitrag zur Optik der Farbanstriche", Zeitschrift für technische Physik 12 (1931).
- Robert Deegan and others, "Capillary flow as the cause of ring stains from dried liquid drops", Nature 389 (1997): why
  coffee leaves rings.
