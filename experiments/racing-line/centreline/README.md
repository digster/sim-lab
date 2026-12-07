# Centre Line

Down the middle of the track: the line every driver learns not to drive,
and the baseline the others are measured from.

## The idea

Every offset is zero. The car turns each corner on the track's own centre
radius and uses none of the track's width to open it out; it is as long as
the track itself.

## How it works

[`model.ts`](model.ts) sets every offset to zero; the speed comes from the
shared solver ([`../shared/profile.ts`](../shared/profile.ts)).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Track | Hairpin and esses, Oval, Chicanes, Circle |
| Track width | The room every other line has to use |
| Downforce | None, a road car's spoilers, a race car's wings |

Drag the yellow corner points to reshape the track; R starts again.

## What to look for

- 38.75 s round the Hairpin and esses, 890 m; the other lines are 0.5 to
  4.8 s quicker.
- On the **Circle**, every line is the centre line's shape, and the lap is
  the textbook 2π R / √(μ g R) (the tests check it on a true circle).

## References

- William F. Milliken and Douglas L. Milliken, *Race Car Vehicle
  Dynamics*, SAE (1995).
