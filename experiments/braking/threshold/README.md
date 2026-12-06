# Threshold Braking

A fixed brake pressure, just short of locking the wheels: what a driver
trained to brake without ABS aims for, squeezing the pedal to a point and
holding it there.

## The idea

The most a tyre can brake is at the peak of its grip-against-slip curve,
just before it locks. A brake pressure that brings the front tyres there
and no further stops the car nearly as short as the tyres allow, and the
wheels keep turning, so the car still steers.

The catch is that the right pressure depends on the road. Set for a dry
road, the same pressure locks the wheels on a wet one; set for a wet one,
it leaves grip unused on a dry one. And the pressure goes to all four
brakes in the fixed front-to-rear balance, so when the front tyres are at
their peak the rear ones may not be. When the brakes fade, a fixed pressure
has nothing in reserve.

## How it works

[`model.ts`](model.ts): each brake gets the lower of the pedal's demand and
the set share of its full pressure, as the pedal would give it.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scene, Road | As [no ABS](../locked/README.md) |
| Brake pressure | The share of full pressure held (68%: just short of locking on a dry road) |

Preset **Set for a wet road**: 50%, on a wet road.

## What to look for

- **Straight stop** (dry): 43.6 m with the wheels turning. Short of ABS's
  39.6 m: the rear tyres are not at their peak (the brake balance).
- **Wet road** (preset "Straight stop on a wet road"): the same 68% locks
  the wheels, 57.2 m; set for the wet road (50%) it stops in 56.5 m on wet
  and the same 56.5 m on dry, where it has grip to spare.
- **Brake and swerve**: on dry it clears the obstacle (0.91 m); on wet it
  locks and hits it at 63 km/h.
- **Repeated stops**: it fades worst: its stops grow from 66.7 to 94.9 m
  as the discs reach 550 °C, and the last stop from 100 km/h takes 64.1 m.

## Limits

- One fixed pressure: a real driver also eases off as the car slows and
  the load comes off the front.

## References

- Thomas D. Gillespie, *Fundamentals of Vehicle Dynamics*, SAE (1992),
  chapter 3, on brake balance and the best braking.
