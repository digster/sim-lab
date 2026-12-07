# Locked Differential

Both wheels joined solid (a spool): equal speed, and each takes whatever
torque that needs. The best traction there is, and the worst for turning.

## The idea

Lock the two half-shafts together and the axle is one shaft: both wheels
turn at the same speed, always. The engine's torque goes to whichever wheel
can take it: on a split surface the wheel on dry tarmac drives the car
however much its partner on ice slips.

The cost is in corners. The outside wheel must travel further than the
inside one, and a locked axle will not let it: the inside wheel is pushed
forward and the outside one held back, each tyre scrubbing against the
road. The axle winds up (one wheel driving, the other braking), the tyres
wear, and the car resists turning: it runs wide, most of all in tight
turns at low speed. Drag racers, trials cars and many off-road vehicles
(with a switch) use them; road cars do not.

## How it works

[`model.ts`](model.ts): the two rear wheels are one body with twice the
inertia, driven by the axle's torque against both road torques; each
wheel's drive torque is then whatever keeps it turning with the other.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scene | Split-μ launch, tight turn, hairpin exit |
| Scripted throttle | The throttle the script holds |
| Road | The surface for the tight turn and the hairpin |

Keys: W A S D to drive, R to start again.

## What to look for

- **Split-μ launch** (35% throttle): 26 km/h after 5 s, nearly three times
  the open differential's 9; the dry wheel pushes harder than the icy one,
  so the car yaws a little (1.4°) and the driver steers against it. At 50%
  throttle it reaches 43 km/h and yaws 4°.
- **Tight turn**: a 5.04 m circle, 7% wider than the geometry's 4.70 m; the
  rear wheels' torques differ by 1769 N m (in the panel, one positive, one
  negative), and the scrubbing leaves a ring of marks.
- **Hairpin exit**: at full throttle the tail steps out (both wheels drive,
  so the rear axle saturates as a whole).

## Limits

- A perfectly stiff lock; real half-shafts twist a little.
- The scrub is the tyre model's: real tyres hop and chirp in a tight turn
  with a spool.

## References

- William F. Milliken and Douglas L. Milliken, *Race Car Vehicle
  Dynamics*, SAE (1995), chapter 20.
- Thomas D. Gillespie, *Fundamentals of Vehicle Dynamics*, SAE (1992),
  chapter 2.
