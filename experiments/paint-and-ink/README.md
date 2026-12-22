# Paint and Ink

Water, pigment, paper and brushes: what makes a painted picture look painted.

## The problem

A paint program that fills shapes with colour gives something flat. A real wash has a dark line round it, is
grainy where the paper is rough, and shows what lies beneath. Ink runs along fibres. Oil keeps the furrow of every
hair. None of that is drawn by the painter: the material does it, and the painter knows that it will.

So give up drawing the look of paint, and simulate the paint.

## The algorithms

| Algorithm | Paint is | It moves by | It stops because |
|-----------|----------|-------------|------------------|
| [Watercolour](watercolour/README.md) | Pigment in water on rough paper | Water flowing over the sheet | The water dries |
| [Ink on Absorbent Paper](ink/README.md) | Soot in water inside the paper | Water seeping through fibres | It reaches paper too dry to draw more |
| [Oil and Brush](oil/README.md) | A thick paste | The hairs of the brush carrying it | It is stiff |
| [Why Blue and Yellow Make Green](mixing/README.md) | What it takes from the light, wavelength by wavelength | | |

The first three paint a picture by themselves, and then hand you the brush.

## What to look for

- **Where the edge comes from.** In watercolour, from inside: flowing water piles pigment up at dry paper. In ink, from
  the paper: fibres lead it outwards. In oil, from the brush.
- **Mixing.** All three keep *amounts of pigment*, never colours. What colour a mixture has is worked out last, by what
  the pigments do to light (Kubelka and Munk). Glaze yellow over blue in any of them.
- **Nothing gets lost.** In watercolour and ink, what a brush lays down is there to the last grain however long the water
  runs. Added up, the pigment on the sheet is the same after 2,600 steps as after 1,300, to seven figures.

## Checking these shaders without a graphics card

[`scripts/headless/glsl_cpu.py`](../../scripts/headless/README.md) runs the same GLSL on the processor and can read the
buffers out. That is how the numbers here were measured, and how the tests check that pigment is kept.

## Further reading

- Cassidy Curtis, Sean Anderson, Joshua Seims, Kurt Fleischer and David Salesin, "Computer-Generated Watercolor",
  SIGGRAPH (1997).
- Nelson Chu and Chiew-Lan Tai, "MoXi: Real-Time Ink Dispersion in Absorbent Paper", SIGGRAPH (2005).
- William Baxter, Jeremy Wendt and Ming Lin, "IMPaSTo: A Realistic, Interactive Model for Paint", NPAR (2004).
