# Foam

A cluster of bubbles sharing walls, each wall its own coloured film.

## The idea

When bubbles touch, they share a film. The pressure inside a bubble is
higher than outside by `Δp = 4γ / r` (Laplace's law for the two surfaces of
a film; `γ` is surface tension), so a smaller bubble has a higher pressure,
and the wall between two bubbles bulges into the larger one, as a
spherical cap of curvature `1/r₁ − 1/r₂`. **Plateau's laws** sum up what
surface tension does to a foam: films are smooth, three films meet along a
line (a Plateau border) at 120°, and those lines meet four at a time.

This algorithm draws each wall **flat**, on the **radical plane** of the
two spheres: the plane where `|p − c₁|² − r₁² = |p − c₂|² − r₂²`. For two
equal bubbles that is exact (the wall is flat); for similar sizes it is
close. Assigning every point to the bubble whose "power" `|p − c|² − r²`
is lowest gives a **power diagram**, which keeps any number of overlapping
bubbles consistent: each wall exists only where its two bubbles both claim
the point and no third does.

A ray then collects every film it crosses:

- outer surfaces: points on a bubble's sphere outside every other bubble;
- walls: points on a pair's radical plane inside both spheres and owned by
  that pair;

sorts them by distance, and adds them **front to back**: each film reflects
`R` (its thin-film colour, from its own thickness) of the light, and passes
`1 − R` on to the films behind.

## How it works

All in [`foam.frag`](foam.frag), with `soapFilm` and the studio in
[`../shared/film.glsl`](../shared/film.glsl):

- `bubble(i)`: five bubbles' centres and radii, bobbing gently.
- `power`, `owns`: the power diagram.
- `main`: gathers outer-surface and wall hits (up to 24), insertion-sorts
  them, and composites them front to back. Each film's thickness grows
  downwards with slow swirls; walls are a little thicker than outer films.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Bubbles | How many of the five are in the cluster; 2 is a double bubble |
| Thinnest film | The thickness at the top of the cluster, in nanometres |
| Show | The foam, or how many films each ray crosses (white = 10) |

## What to look for

- **Walls seen through walls.** The films between bubbles show their own
  colours, seen through the outer films; where several overlap, the
  picture is a stack of reflections.
- **Double bubble.** With two bubbles the wall is a flat disc where the
  two spheres meet; the outer films meet it at a seam all round.
- *Show: Films crossed*: rays through the middle of the default cluster
  cross up to five films (measured), each adding its reflection.

## Limits

- Flat walls, so the 120° angles of Plateau's laws hold only roughly here
  (exactly for equal bubbles). True walls are spherical caps set by the
  pressure difference.
- No Plateau borders: real foams have thick water channels along the seams,
  which catch the light.
- Reflections are looked up in the studio directly, not traced through the
  rest of the cluster.

## References

- Joseph Plateau, *Statique expérimentale et théorique des liquides soumis
  aux seules forces moléculaires* (1873).
- Denis Weaire and Stefan Hutzler, *The Physics of Foams* (1999).
- Franz Aurenhammer, "Power diagrams: properties, algorithms and
  applications", SIAM Journal on Computing (1987).
- Andrew S. Glassner, "Soap Bubbles: Part 2", IEEE Computer Graphics and
  Applications (2001): rendering foam.
