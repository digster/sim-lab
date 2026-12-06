# Dual-Clutch

Two gearboxes in one: the odd gears on one input shaft with its own
clutch, the even gears on another. While one drives, the next gear is
already engaged on the other, and a change is one clutch handing over to
the other in a fifth of a second, without a gap in the drive.

## The idea

A manual gearbox loses the drive at every change because one clutch serves
every gear. Give the odd and even gears a clutch each, on two concentric
input shafts, and the gearbox can **preselect**: engage the next gear on
the idle shaft while the other drives. Changing is then the handover of an
automatic's clutch-to-clutch change: the on-coming clutch takes over the
engine's torque as the off-going one releases (the torque phase), then
slips the engine down to its new speed (the inertia phase) with the
ignition retarded so the change does not jolt. There is no converter, so
the gears' efficiency (96% here) reaches the wheels; from rest, the first
clutch slips like a manual's, its grip rising with the engine's speed.

## How it works

[`model.ts`](model.ts): ratios 3.46, 2.05, 1.30, 0.97, 0.78, 0.65, a 4.12
final drive, two 450 N m clutches. Both clutches go to the shared clutch
solver at once, each at its own shaft's gear ratio, so a handover is two
couplings between one engine and one driven body, and torque circulates
between them while both hold. The schedule is the automatic's (up at
1900 + 4700 × throttle rpm, down at 1100 + 1800 × throttle), with the gear
ahead preselected (the next up while accelerating, down while slowing).
At idle the first clutch carries a little, so the car creeps; below idle it
backs off so it cannot stall the engine.

## Parameters and keys

| Parameter | Effect |
|-----------|--------|
| Road | The grip the launch is limited by |

Keys: **W** throttle, **S** brake; **R** gives the car back to the script.

## What to look for

- **0–100 km/h in 6.93 s**, 0.26 s quicker than the manual with the same
  engine: none of the manual's 0.37 s of broken drive.
- **The chain**: two clutch links, one green (driving), one grey (open,
  its gear waiting); during a change the on-coming link turns orange for a
  moment.
- **The force over time**: a small blip at each change, never a gap.
- **Creep**: 6.7 km/h at idle with no pedal pressed.

## Limits

- Dry or wet clutch heat and wear are not modelled; real dual-clutch boxes
  limit how long they let a launch slip.
- Preselection guesses up or down from the throttle; a real gearbox reads
  more (braking, cornering, the driver's paddles).

## References

- Harald Naunheimer, Bernd Bertsche, Joachim Ryborz and Wolfgang Novak,
  *Automotive Transmissions*, 2nd edition, Springer (2011), on dual-clutch
  transmissions.
