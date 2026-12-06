# Open Differential

Equal torque to each wheel, whatever their speeds: the differential in
almost every car, and the reason one wheel on ice can leave a car stuck.

## The idea

The engine turns the differential's case. Inside, bevel gears (spider
gears) on a cross-shaft turn with the case and mesh with a gear on each
half-shaft. If the wheels turn at the same speed, the spider gears do not
spin and the case drives both alike. Round a corner the spiders spin on
their shaft, letting one side run faster and the other slower by the same
amount: the case turns at the average of the two wheels.

The spider gears are a balance beam: they push both side gears equally, so
**each wheel gets half the torque**, always. That is fine while both tyres
can take it. When one cannot (on ice, or lifted off the ground), it spins,
and the torque it can take, tiny, is all its partner gets too.

## How it works

[`model.ts`](model.ts): each rear wheel gets half the axle's torque and
spins up or down under it, its road torque and its brake. The case's speed
(the average) is what the gearbox sees.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scene | Split-μ launch, tight turn, hairpin exit |
| Scripted throttle | The throttle the script holds |
| Road | The surface for the tight turn and the hairpin |

Keys: W A S D to drive, R to start again.

## What to look for

- **Split-μ launch** (35% throttle): 9 km/h after 5 s; the left wheel spins
  105 km/h faster than the car, and both wheels get 116 N m, about what the
  wheel on ice can push.
- **Tight turn**: a 4.72 m circle against the geometry's 4.70 m; no wind-up.
- **Hairpin exit**: the inside rear wheel is light, so at more throttle it
  spins first and limits the drive.

## Limits

- No friction inside the differential (a real one passes a few percent
  more to the slower wheel).
- No brake-based traction control, which most modern cars use to make an
  open differential behave like a limited-slip one.

## References

- William F. Milliken and Douglas L. Milliken, *Race Car Vehicle
  Dynamics*, SAE (1995), chapter 20.
- Harald Naunheimer, Bernd Bertsche, Joachim Ryborz and Wolfgang Novak,
  *Automotive Transmissions*, 2nd edition, Springer (2011), on
  differentials.
