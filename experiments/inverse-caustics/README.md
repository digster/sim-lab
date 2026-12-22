# Inverse Caustics

Draw a picture, and have a sheet of clear glass sculpted so that plain
sunlight through it paints the picture on the table below. Three ways to
find the glass: morph a mesh, move the light as little as possible, or
follow the gradient back through the lens.

Draw on the small square (Shift rubs out, C clears, R brings the preset
back); drag elsewhere to orbit.

## The problem

The wobbling net of light at the bottom of a swimming pool is a **caustic**:
the water's slopes bend sunlight, and where rays crowd together it is
bright. Going from surface to light is easy, one application of Snell's law
per ray. The inverse is a design problem: *which surface throws this
picture?* It is sold as "magic windows" and used for car headlights, where
every photon should land on the road.

Two facts make it possible:

- **Glass moves light by its slopes.** Under a surface of height `h`, a ray
  lands about `D (η − 1) ∇h` to the side, with `D` the distance to the table
  and `η` = 1.5 the glass's refractive index.
- **Light is only moved, never made.** To double the brightness of a patch,
  twice its area of glass has to aim there, and somewhere else goes dark.

So the job is to find a **map** from the glass to the table, one that
squeezes area where the picture is bright, and that is also the slope of a
single surface. Nothing can go quite black: a dark patch must still be
covered by a stretched bit of glass, or the surface would tear.

## The algorithms

| Algorithm | Finds | How | Rounds to settle |
|-----------|-------|-----|------------------|
| [Mesh Morph](mesh-morph/README.md) | Where each corner of a grid should land | Push the grid about until each square deserves its light | about 40 |
| [Optimal Transport](optimal-transport/README.md) | The map that moves light least | Solve the Monge-Ampère equation with repeated Poisson solves | about 40 |
| [Gradient Descent](gradient-descent/README.md) | The surface itself | Back-propagate the picture's error through the rays | about 150 |

The light shown is always traced from the finished glass by exact Snell's
law ([`shared/optics.ts`](shared/optics.ts)), so a solver cannot flatter
itself. Measured (average error over average light, with the sun's real
width of 0.53°, the table one glass-width away, 128 × 128 squares):

| Picture | Mesh Morph (80 rounds) | Optimal Transport (80) | Gradient Descent (300) |
|---------|------------------------|------------------------|------------------------|
| Cat | 5.1% | 7.1% | 3.1% |
| Star | 4.4% | 6.7% | 4.8% |
| Spiral | 3.0% | 4.4% | 1.7% |
| Rings | 9.8% | 15.0% | 6.2% |
| Sim Lab | 9.2% | 13.3% | 3.6% |

A round takes about 30 ms for the first two and 17 ms for the last (Node, on
a cloud machine). The panel's "light in the wrong place" is half this error:
every bit of misplaced light is counted once where it is missing and once
where it lands.

## What to look for

- **The relief is almost nothing.** The cat needs 27 mm of relief on a 20 cm
  sheet with the table 20 cm away; move the table to 2.5 widths and
  11 mm does.
- **The sun has a size.** *A lamp too big* (2° across, further away) smears
  the picture whatever the glass. This is why such glass is shown with the
  sun or a small lamp.
- **Deep blacks** cost relief: light has to come from further away.
- **Bold strokes.** Draw a thin line and a fat blob. The same light has to
  be found for both, so the blob is dimmer if the line is added.

## Further reading

- Yonghao Yue, Kei Iwasaki, Bing-Yu Chen, Yoshinori Dobashi and Tomoyuki
  Nishita, "Poisson-Based Continuous Surface Generation for Goal-Based
  Caustics", ACM Transactions on Graphics 33 (2014).
- Yuliy Schwartzburg, Romain Testuz, Andrea Tagliasacchi and Mark Pauly,
  "High-contrast Computational Caustic Design", SIGGRAPH (2014).
- Marios Papas et al., "Goal-based Caustics", Eurographics (2011).
- Matt Ferraro, "Hiding Images in Plain Sight: The Physics of Magic Windows"
  (2021): <https://mattferraro.dev/posts/caustics-engineering>.
