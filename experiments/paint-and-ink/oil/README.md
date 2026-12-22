# Oil and Brush

Paint that stays where it is put, and brushes that never stay clean.

## The idea

The canvas holds, at every place, **how much** of each of four paints lies there. Together they are how thick it lies.

A brush is a row of 48 hairs, and **each holds its own paint**. Wherever a hair touches the canvas it lays down part of what it
holds, and takes up part of what lies there. That is all, and it is enough:

- draw a yellow brush through wet blue, and it goes green and carries the green along,
- a brush runs out, and then only smears,
- hairs do not all reach equally far down, so every stroke is furrowed lengthwise.

Oil paint is stiff: it slumps only where one place stands higher than the next by more than it can bear. So ridges stay.

**The painting.** Eight brushes work at once, as a hurried painter's might. First come broad strokes that lay in the large forms.
Then smaller ones over them, and the smallest only where there is something to see: of five places picked by chance, the one where
the picture changes most. Every stroke follows the flow of what it paints, and stops where the subject changes.

## How it works

- [`motif.glsl`](motif.glsl) is what the painter looks at: which paints at a place (`wanted`), and which way to go (`going`).
- [`brush.frag`](brush.frag) chooses the strokes.
- [`bristles.frag`](bristles.frag) is the paint in the hairs, [`paint.frag`](paint.frag) that on the canvas; [`contact.glsl`](contact.glsl) says
  where they meet.
- [`image.frag`](image.frag) works out the colour of the mixture (Kubelka and Munk) and lights the ridges from the upper left.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Tool | A brush dipped anew for each stroke, a clean one that only smears, or a knife that scrapes |
| Paint, Paint on the brush | |
| How hard it presses | How much it takes up of what lies there |
| Stiffness of the paint | At 0 it levels like syrup |
| Relief | How strongly the light shows the ridges |
| Show | The picture, its thickness, or the same amounts mixed as light |

## What to look for

- **Along the hills** the brush drags sky into the field and field into the sky. Nobody chose those greens.
- **Mixed as light, not as paint**: the same canvas with colours averaged as a screen would. The greens turn grey.
- **The rings round the sun** are single strokes. Look at one in *How thick it lies*: ridges at both its edges.
- **Paint over it** with a clean brush.

## Limits

- What a hair takes up is judged at three places under it, so paint is not kept to the last grain, as it is in the other two.
- Paint has no body of its own here: it does not curl in front of the brush.
- Nothing dries. Real painters wait a week for the next layer.

## References

- William Baxter, Jeremy Wendt and Ming Lin, "IMPaSTo: A Realistic, Interactive Model for Paint", NPAR (2004).
- Aaron Hertzmann, "Painterly Rendering with Curved Brush Strokes of Multiple Sizes", SIGGRAPH (1998).
- Vincent van Gogh, *De sterrennacht* (1889), to which the sky owes everything.
