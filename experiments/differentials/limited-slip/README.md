# Limited-Slip Differential

An open differential with friction clutches between its sides: when one
wheel starts to spin, the clutches pass torque to its partner. Most of a
locked differential's traction, little of its scrub.

## The idea

In a clutch-pack (Salisbury) limited-slip differential, stacks of friction
plates join each side gear to the case. Springs press them with a
**preload**; and the cross-shaft that drives the spider gears sits in
ramped slots, so the more torque goes through, the harder it pushes the
side gears apart and squeezes the plates. While the wheels turn at the same
speed the plates do not slip and pass nothing. When one wheel turns faster
than the other, the plates slip, and their friction takes torque from the
faster wheel and gives it to the slower one:

    TL = T/2 − Tc,   TR = T/2 + Tc,   |Tc| ≤ preload + locking × |T| / 2

So the wheels' torques can differ by up to the **locking** share of the
input (40% here) plus twice the preload. A wheel on ice no longer limits its
partner to its own tiny torque. In a gentle corner with little torque, the
clutches hardly hold and the axle turns freely.

The friction turns power into heat: the axle takes in T (ωL + ωR)/2, the
wheels take out TL ωL + TR ωR, and the difference is Tc (ωL − ωR) in the
plates.

## How it works

[`model.ts`](model.ts): the shared clutch solver (`couple` in
[`../shared/powertrain.ts`](../shared/powertrain.ts)) joins the two wheels,
each driven by half the axle's torque against its road torque, with the
clutch's capacity from the preload and the input: locked when it can hold
them together, slipping at its capacity otherwise.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scene, Scripted throttle, Road | As the [open differential](../open/README.md) |
| Preload | The springs' share: holds even with no torque going through |
| Locking | The share of the input torque the ramps add |

Preset **Nearly locked** (90%, 200 N m preload): close to the spool.

## What to look for

- **Split-μ launch** (35% throttle): 21 km/h after 5 s, between the open
  differential's 9 and the locked one's 26; the left wheel still spins
  (38 km/h faster than the car), less than the open one's 105.
- **Tight turn**: a 4.74 m circle (the open one's is 4.72, the locked
  one's 5.04); the wheels' torques differ by only 153 N m.
- **Raise the locking** and watch it move towards the locked differential
  in both scenes.

The tests check the bound on the torque difference and that the power lost
is exactly the clutch's heat, never negative.

## Limits

- One locking share for driving and for coasting; real units have
  different ramp angles for each (1-way, 1.5-way, 2-way).
- Torsen (gear-type) and viscous differentials work differently; this is
  the clutch type.

## References

- William F. Milliken and Douglas L. Milliken, *Race Car Vehicle
  Dynamics*, SAE (1995), chapter 20.
- Harald Naunheimer, Bernd Bertsche, Joachim Ryborz and Wolfgang Novak,
  *Automotive Transmissions*, 2nd edition, Springer (2011), on limited-slip
  differentials.
