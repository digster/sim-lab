# Rear-Wheel Drive

The engine drives the rear wheels through a propeller shaft; the front
wheels only steer. The classic layout, kept by sports cars and larger
saloons, and the reference car's own.

## The idea

- **Accelerating loads the driven tyres.** The weight shifts back by
  m ax h / L as the car speeds up, onto the rear axle, so the harder it
  pulls the more grip it has: the most it can accelerate at is
  μ g a / (L − μ h), the load transfer working for it. Climbing helps too.
- **Steering and driving are split.** The front tyres spend all their grip
  on steering, the rear on driving and holding the tail. But the rear
  tyres do two jobs at once: power in a slippery corner takes the grip that
  holds the tail, and the tail steps out (oversteer), which a driver must
  catch with opposite lock.

A front engine with rear drive puts the weight near the middle; a mid or
rear engine puts more of it on the driven wheels still.

## How it works

[`model.ts`](model.ts): the gearbox's torque (after the 3.15 final drive)
goes to the rear axle through an open differential (half to each wheel,
`openAxle` in [`../shared/layout.ts`](../shared/layout.ts)), and the gearbox
turns at the rear wheels' average speed. Traction control, when on, trims
the throttle so that neither rear wheel spins past the slip of the road's
peak grip.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scene | Launch, hill start on snow, power or lift-off in a corner, circuit |
| Road | Dry, wet, snow, ice (the hill is always snow) |
| Traction control | Off: full throttle reaches the wheels |
| Weight on the front | Moves the centre of gravity along the wheelbase |

Preset **Mid-engine**: 42% on the front.

## What to look for

- **Launch** (dry): 0.65 g from 10 to 30 km/h (the closed form: 0.67 g) and
  7.23 s to 100 km/h: half as hard again as front drive off the line. The
  rear friction circles grow as it pulls away.
- **Power in a wet corner, no traction control** (preset): the tail steps
  out and, with the steering held, the car spins (the yaw rate reaches
  twice what the steering asks for). With traction control on a dry road
  it does not: the light inside rear wheel spins first, and the open
  differential gives the outside one no more torque than that.
- **Hill start on snow**: it climbs, slowly (50 m in 23.4 s); the slope
  puts weight on its driven wheels.
- **Mid-engine**: 0.69 g on dry, as much as the engine gives, and 0.19 g on
  snow (0.16 g with the reference car's weight).
- **Circuit on snow**: 76.98 s, as quick as front drive; floor the throttle
  out of the corners and it spins off.

## Limits

- An open differential: the classic power slide needs a limited-slip one
  (see the Differentials experiment) to keep both rear wheels driving.
- No stability control, which in most modern cars brakes a wheel to stop
  the slide.

## References

- Thomas D. Gillespie, *Fundamentals of Vehicle Dynamics*, SAE (1992),
  chapter 2.
- William F. Milliken and Douglas L. Milliken, *Race Car Vehicle
  Dynamics*, SAE (1995), on the effects of drive on steady-state
  cornering.
