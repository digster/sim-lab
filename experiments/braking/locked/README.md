# No ABS

Each brake gets what the pedal asks. At full pedal that is more than the
tyres can take, so the wheels lock and the car slides to a stop.

## The idea

The pedal pushes a master cylinder; the pressure reaches every brake at
once, shared 72 : 28 between front and rear (the brake balance). A brake's
torque is the pressure times its pads' grip; while that is less than the
tyre can push against the road, the wheel slows with the car. Past it, the
brake wins: the wheel stops turning and the tyre slides.

A sliding tyre still brakes, with the road's sliding friction, which is
less than its peak (how much less depends on the road: in this tyre model
92% of the peak on dry, 78% on wet, 95% on snow, 96% on ice). But its
force points against the sliding, straight back along the car's path:
turning the front wheels changes nothing, and the car goes where it was
heading. On a road that grips differently on each side, the grippier side
brakes harder and turns the car, and with the wheels locked nothing holds
it straight.

## How it works

[`model.ts`](model.ts) gives each brake the pedal's demand. The shared
brakes ([`../shared/brakes.ts`](../shared/brakes.ts)) fill the brakes in
about 0.12 s and turn pressure into torque through the pads.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scene | Straight stop, split-μ stop, brake and swerve, repeated stops |
| Road | Dry, wet, snow, ice (split-μ is ice and dry) |

Keys: W A S D to drive, S brakes, R starts again.

## What to look for

- **Straight stop**: 41.7 m on dry, 56.7 m on wet (ABS: 39.6 and 48.7);
  in the grip panel the dots run to the right-hand end of the curve and
  stay there. On snow (120.3 m) and ice (309.6 m) it is about as short as
  any but the ideal controller: this tyre model's curves for those roads
  barely fall when locked.
- **Brake and swerve** (preset): the steering turns and the car does not;
  it hits the obstacle at 43 km/h.
- **Split-μ stop** (preset): the dry side brakes, the icy side hardly, and
  the car spins (90°).
- **Repeated stops**: the discs stay cool (69 °C): a sliding tyre turns the
  car's energy into heat in the rubber, not in the brakes.

## Limits

- The sliding tyre is the same curve as the rolling one; real tyres heat,
  wear flat spots and sometimes grip less still when locked.

## References

- Thomas D. Gillespie, *Fundamentals of Vehicle Dynamics*, SAE (1992),
  chapter 3.
