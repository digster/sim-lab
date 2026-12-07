# Two-Track

Four wheels, each with its own load, slip, spin and tyre. Cornering moves
load from the inside wheels to the outside ones, and the anti-roll bars
decide which axle takes more of it: that is how real cars are balanced.

## The idea

In a turn at lateral acceleration ay, the body's weight acting at height h
pushes the outside wheels down and lifts the inside ones by

    ΔFz = m ay h / t

for track width t. The springs and anti-roll bars share that between the
axles in proportion to their roll stiffness. It matters because a tyre's
grip grows more slowly than its load (load sensitivity): an axle whose
pair of tyres carries unequal loads grips less than the same pair evenly
loaded. So **stiffening the front anti-roll bar** puts more of the load
transfer on the front axle, costs it grip, and makes the car **understeer**
more; stiffening the rear bar makes it **oversteer**. Engineers tune a car's
balance this way.

Two more things only four wheels have:

- **Ackermann steering**: the inside front wheel turns more than the
  outside one, so both roll round the same centre at parking speeds.
- **An open differential**: both driven rear wheels get the same torque.
  Accelerating out of a corner, the lightly loaded inside wheel reaches
  its grip first and spins up, and its partner cannot get more torque
  than it.

## How it works

[`model.ts`](model.ts): each step, the four loads (static, then
fore-and-aft and side-to-side transfer from the accelerations, lagged
0.12 s as a sprung body follows them), each wheel's velocity in its own
frame, the tyre forces from the shared `TyreSlip`, the spins (equal drive
torque on the rear wheels, brakes on all four), and the body, with the
yaw moment from every wheel's force about the centre of gravity.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Manoeuvre, Road, Test speed, Step steer angle, Sine with dwell amplitude | See the [experiment](../README.md) |
| Front / rear tyre stiffness factor | The slope of each axle's tyre curve |
| Front share of roll stiffness | How much of the lateral load transfer the front axle takes (the anti-roll bars' balance) |

## What to look for

- **The anti-roll balance on the skidpad**: the most it holds, as the
  front's share of roll stiffness changes: 0.86 g at 0.3 (stiff rear bar:
  the tail steps out at the limit), 0.90 g at 0.45, 0.84 g at the default
  0.6, 0.79 g at 0.8 (stiff front bar: it runs wide sooner). The best
  grip is near balance; road cars give some of it up for stable
  understeer.
- **Less grip than the single-track**: 0.84 g against 0.95 g on the
  skidpad. The single-track model's tyres share their axle's load
  equally; here the outside tyres carry more, and load sensitivity costs
  the pair grip.
- **The friction circles**: the outside tyres' circles are larger (more
  load), the inside ones smaller; in a hard corner the inside rear can
  run out of grip first.
- **Lift-off** tightens the line by 22%, more than the single-track's
  16%: the lateral load transfer adds to the rear's loss.
- **The open differential**: drive it on snow and accelerate out of a
  corner: the inside rear wheel spins up (its tyre marks) while the
  outside one does little.

## Limits

- Load transfer without body roll: no roll angle, no suspension
  geometry (camber, roll steer), no roll centres; the bars' effect is
  only the share of the transfer.
- An open differential only; [Differentials](../../differentials/README.md)
  compares others, and [Drive Layouts](../../drive-layouts/README.md)
  front, rear and all-wheel drive.

## References

- William F. Milliken and Douglas L. Milliken, *Race Car Vehicle
  Dynamics*, SAE (1995), chapters 16 and 18, on load transfer and
  balance.
- Thomas D. Gillespie, *Fundamentals of Vehicle Dynamics*, SAE (1992),
  chapter 7, on suspension and roll stiffness.
- Hans B. Pacejka, *Tire and Vehicle Dynamics*, 3rd edition,
  Butterworth-Heinemann (2012), chapter 1, the two-track model.
