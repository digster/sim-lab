# Linear Tyre

The simplest tyre: force in proportion to slip, until friction caps it.

## The idea

For small slips a tyre behaves like a spring: twice the slip angle, twice
the sideways force. The slope is the **slip stiffness** (the cornering
stiffness, for slip angles): about 19 newtons of force per newton of load
per unit of slip for a road tyre on dry tarmac, so a 4 kN load gives
about 1.3 kN per degree. Nothing can exceed friction times load, so the
force stops there:

    F = min(k · Fz · |s|, μ · Fz),   along the slip s = (κ, tan α)

## How it works

[`model.ts`](model.ts) is the formula above, applied to the slip vector so
that braking and cornering share one friction circle. The patch either
grips (green) or, at the cap, slides (orange): there is nothing in between.
The rig ([`../shared/rig.ts`](../shared/rig.ts)) sweeps the slip and draws
everything.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Sweep | What the rig varies: slip angle, slip ratio, a slip angle while braking or driving at a set slip ratio (*Combined*), or nothing (*Hold*; press on the plot to set the slip) |
| Load | Vertical load on the tyre; the plot also shows half and one and a half times it |
| Road | Sets μ: 1.0 dry, 0.82 wet, 0.3 snow, 0.1 ice |
| Slip ratio while combining | The braking (−) or driving (+) slip held during *Combined* |
| Slip stiffness per newton of load | The slope k |

## What to look for

- **The corner.** With the defaults the force reaches μFz at 3.0° and then
  stays flat. A real tyre (the [Magic Formula](../magic-formula/README.md))
  is at 3.02 kN there, not 3.98: the linear model overestimates grip just
  below the limit by a third.
- **No warning.** All grip, then all sliding: a car on linear tyres would
  give its driver nothing to feel before it let go.
- **The friction circle** is a perfect circle: braking takes grip from
  cornering exactly as the vector sum says.

## Limits

- No peak and no fall after it: sliding friction is the same as the peak.
- No load sensitivity (the force at the cap is exactly μFz at any load),
  and no aligning torque.
- Right only for small slips. That is enough for the [linear bicycle
  model](../../handling/linear-bicycle/README.md) of Vehicle Handling,
  which explains understeer and stability with it, but not for anything
  near the limit.

## References

- Hans B. Pacejka, *Tire and Vehicle Dynamics*, 3rd edition,
  Butterworth-Heinemann (2012), section 1.3.
- Thomas D. Gillespie, *Fundamentals of Vehicle Dynamics*, SAE (1992),
  chapter 10.
