# Manual

Six gears and a friction clutch, worked by the driver: the script, or you.

## The idea

The **clutch** is a friction plate clamped between the engine's flywheel
and a pressure plate by springs; the pedal takes the clamping off. Pedal
up, it can carry 400 N m, more than the engine makes, so it locks and the
engine turns with the wheels through the gear. Part way, it carries only
what its reduced clamping allows and slips; the torque times the slip
speed is heat in the plate. Fully down, it carries nothing.

Pulling away needs that slip: the wheels are still and the engine must
not be, so the clutch is let up while the engine is held at speed, and
locks once the two have met. Let it up too fast with the engine too slow
and the clutch drags the engine below the speed it can run at (here
380 rpm): it **stalls**. Each change of gear takes the drive away: clutch
down, lift off, change, clutch up.

**When to change.** Changing up drops the engine's speed by the ratio
between the gears. The quickest change point is where the next gear gives
more force at the wheels than this one at the same road speed: where their
arches cross on the tractive-force diagram, or at the limiter if they do
not. With this engine's flat torque they barely cross (fifth to sixth at
6670 rpm), so the script changes at the limiter.

## How it works

[`model.ts`](model.ts): six ratios (3.62, 2.19, 1.52, 1.16, 0.92, 0.76) and
a 3.9 final drive, 95% efficient. Each step the clutch solver
(`couple` in [`../shared/powertrain.ts`](../shared/powertrain.ts)) joins the
engine (inertia 0.18 kg m²) to the driven body (the rear wheels and the
gearbox's input through the ratio): locked if it can carry what locking
needs, slipping at its capacity otherwise, momentum kept when the speeds
meet. The clutch bites in the middle of the pedal's travel (its capacity
rises with the square of the engagement). The script pulls away holding about
2800 rpm with the throttle while the clutch comes up at a steady pace that
slows if the revs sag, then changes at the best points
(`bestShifts`), the clutch down for 0.12 s and up over 0.25 s.

## Parameters and keys

| Parameter | Effect |
|-----------|--------|
| Road | Dry, wet, snow or ice: the grip the launch is limited by |

Keys: **W** throttle, **S** brake, **C** (or Shift) clutch, **1–6** gears,
**N** neutral, **K** starter; **R** gives the car back to the script.

## What to look for

- **0–100 km/h in 7.19 s**: the drive is broken twice (first to second,
  second to third) for 0.37 s in all, and 40 kJ of heat goes into the
  clutch at the launch.
- **The launch**: the clutch link orange for a second, the engine held
  between 2500 and 3000 rpm while the car gathers speed and the force
  stays at the tyres' grip (about 9 kN), then the link green when the
  speeds meet.
- **Stall it**: take over, select first (1) with the clutch up (C
  released) at a standstill: the engine dies (the tests check that
  dropping the clutch at 1000 rpm stalls it and at 2800 rpm with full
  throttle does not). Clutch down, N, K to restart.
- **Slip it**: hold the clutch half down at high revs and watch the heat
  count rise.

## Limits

- No synchromesh, gate or shift time beyond the clutch's (the [Layshaft
  Gearbox](../../gears/layshaft-gearbox/README.md) shows those).
- One clutch characteristic, no wear or fade with heat; no driveline
  wind-up or shunt.

## References

- Harald Naunheimer, Bernd Bertsche, Joachim Ryborz and Wolfgang Novak,
  *Automotive Transmissions*, 2nd edition, Springer (2011), chapters on
  starting elements and manual gearboxes.
- Thomas D. Gillespie, *Fundamentals of Vehicle Dynamics*, SAE (1992),
  chapter 2.
