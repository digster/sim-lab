# Planetary System

The sun's planets from 1 January 2000, for as long as you like.

## The idea

A planet's way is *nearly* an ellipse. The sun holds it; the other planets tug at it, a thousand times more weakly or less.

Leapfrog knows nothing of that. It takes hundreds of steps to feel its way round each ellipse, though we have known the ellipse since Kepler. **Wisdom and Holman** (1991) split the work:

1. **glide**: move everyone along their own ellipse, exactly, as if there were only the sun;
2. **push**: change everyone's speed by what the others pull;

and so on in turn, half a push before and after, as leapfrog does. What is stepped is only the small part, so the error is small too, by the mass of the planets against the sun's. And it is as faithful as leapfrog: the error does not grow.

With this it was shown that the solar system is not a clockwork. On the scale of a hundred million years nobody can say where the earth will be.

## How it works

In [`system.ts`](system.ts):

- `kepler` moves a body along its ellipse, by solving Kepler's equation for how much further round it is.
- `kick` gives the pushes. Asteroids are pulled and do not pull.
- Places are counted from the sun, but speeds from the centre of mass. That needs a third small motion (`shift`), the sun's own, and makes everything else simple.
- `leap` is plain leapfrog, to compare.
- The planets come from the elements of the Jet Propulsion Laboratory.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scene | The planets; the asteroid belt; a star that goes by |
| Jupiter's mass | |
| Method, Step | |
| The other star's mass, How near it comes | |
| Squeeze distances | Draws the square root of each distance, or the inner planets would be a dot |

## What to look for

**Is it right?** The tests let it run from January 2000 and ask when Mars comes nearest to the earth. It says 0.3726 times the distance to the sun, late in August 2003. It was 0.3727, on the 27th, the nearest for 60,000 years.

**At equal steps**, a thousand years, energy off by:

| Step | Wisdom and Holman | Leapfrog |
|---|---:|---:|
| 8 days | 1.5 × 10⁻⁷ | 4.8 × 10⁻⁵ |
| 2 days | 1.1 × 10⁻⁸ | 4.5 × 10⁻⁶ |

With leapfrog at 8 days, Mercury's ellipse is 0.15 from a circle after a thousand years instead of 0.21.

**The gaps.** Daniel Kirkwood saw in 1866 that there are no asteroids at certain distances. There one would go round exactly three times (or five times in two, or twice) while Jupiter goes round once. So it meets Jupiter at the same places again and again, and the tugs add up instead of cancelling. Its ellipse gets longer, until it
comes near Mars or Jupiter and is thrown out.

Asteroids left after 100,000 years, of those that began there:

| Jupiter's mass | At 3:1 | At 5:2 | From 2:1 outwards |
|---|---:|---:|---:|
| 2 times | 37 of 40 | 46 of 47 | 88 of 135 |
| 5 times | 26 of 40 | 36 of 47 | 45 of 135 |
| 10 times | 6 of 40 | 19 of 47 | 17 of 135 |

With the true Jupiter it takes a million years and more. The heavy one hurries.

**A star goes by**, as near as Neptune. Neptune's ellipse is drawn out to 0.9 from a circle, Uranus's to 0.3. The earth notices nothing. Then send it through at 6.

## Limits

- Two planets that come close to each other need shorter steps than this method allows.
- Einstein is left out. Mercury's ellipse turns by 43 seconds of arc a century less than it should.
- The other star flies straight, whatever pulls at it.

## References

- Jack Wisdom and Matthew Holman, "Symplectic maps for the n-body problem", The Astronomical Journal 102 (1991).
- Martin Duncan, Harold Levison and Man Hoi Lee, "A Multiple Time Step Symplectic Algorithm for Integrating Close Encounters", The Astronomical Journal 116 (1998): these coordinates.
- Jacques Laskar, "A numerical experiment on the chaotic behaviour of the Solar System", Nature 338 (1989).
- Jack Wisdom, "The origin of the Kirkwood gaps", The Astronomical Journal 87 (1982).
- Myles Standish and James Williams, "Keplerian Elements for Approximate Positions of the Major Planets", JPL.
