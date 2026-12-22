# Optimal Velocity

The least that is needed for a jam: drivers who want the speed that suits the
gap, and take a moment to get to it.

## The idea

Every gap has a speed that suits it, `V(h)`: none when nose to tail, all out
on an open road, a steep S between. Each driver drifts towards it:

`dv/dt = κ [V(h) − v]`

That is all. Yet for some gaps even flow cannot last. Suppose one car falls a
little behind. The one after it sees its gap shrink and wants to slow, but
only gets there after about `1/κ` seconds, by when the gap has shrunk
further, so it slows too much. Working it through gives a rule of rare
simplicity: even flow lasts if `κ > 2 V′(h)`.

Where it does not, the road parts into two: stretches of fast, open traffic
and jams, with the same two gaps everywhere, whatever the average.

## How it works

[`bando.ts`](bando.ts): `suits` is the S-curve and `slope` how steep it is;
`breaks` solves the rule for the range of gaps that cannot last; `Line.step`
moves the cars by the classical Runge-Kutta method. They start evenly but for
a couple of centimetres.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Briskness | κ. Turn it while it runs |
| Cars, Length | The average gap: 25 m to begin with, the worst there is |
| Top speed | Steeper S, so more briskness needed |

## What to look for

- **The loop.** In the lower chart each car is a dot. Even flow is one dot on
  the red part of the curve. As it breaks up the dots spread into a loop that
  every car goes round: braking above the curve (still fast though the gap
  has closed), pulling away below it.
- **The edge.** With 60 cars the rule asks for 2.64 a second. At 2.4 waves grow
  slowly to a few km/h; at 2.7 they fade.
- **Too full to jam.** With 95 cars at 1.9 a second they crawl, evenly: both
  ends of the S are gentle.
- **Turn briskness up** during a jam: it melts from its edges.

## Limits

- Drivers do not look at how fast the gap is closing, and it shows. Below
  about 1.2 a second these cars run into each other; the panel counts them.
- To brake as they do, real drivers would need several m/s² more than they
  use.

## References

- Masako Bando et al., "Dynamical model of traffic congestion and numerical
  simulation", Physical Review E 51 (1995).
- Gábor Orosz, R. Eddie Wilson and Gábor Stépán, "Traffic jams: dynamics and
  control", Philosophical Transactions of the Royal Society A 368 (2010).
