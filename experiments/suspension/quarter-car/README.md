# Quarter Car

One corner of the car, as two masses on two springs: the share of the body
above the wheel on the suspension spring and damper, the wheel on its
tyre. The smallest model that has both of a car's ride resonances.

## The idea

    ms z̈s = −ks (zs − zu) − c (żs − żu)
    mu z̈u =  ks (zs − zu) + c (żs − żu) − kt (zu − zr)

The body (ms = 320 kg) on its spring bounces at about √(ks / ms) / 2π,
1.15 Hz here; the wheel (mu = 40 kg) between the suspension spring and the
far stiffer tyre (kt = 200 kN/m) hops at about √((ks + kt) / mu) / 2π,
11.8 Hz. Between them the springs isolate the body from the road; at them
it rings.

A sine road of height Zr at frequency f gives, with s = 2πif,

    Zs/Zr = kt (c s + ks) / D,   Zu/Zr = kt (ms s² + c s + ks) / D,
    D = (ms s² + c s + ks)(mu s² + c s + ks + kt) − (c s + ks)²

so comfort (the body's acceleration, (2πf)² Zs) and road holding (the
tyre's load, kt (Zu − Zr)) can be drawn against frequency: the frequency
response. The damper's ratio ζ = c / 2√(ks ms) sets how much each
resonance rings and how much road passes between them.

## How it works

[`model.ts`](model.ts) makes the passive damper; the model, the transfer
functions and the modes are in [`../shared/quarter.ts`](../shared/quarter.ts)
(fourth-order Runge-Kutta at 0.5 ms, the road varying in a straight line
across each step), and the roads in [`../shared/road.ts`](../shared/road.ts).
The sketch measures the response on the frequency sweep (the largest
acceleration and load over each half second, per metre of road) and puts it
on the exact curves.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Road | A bump, a pothole, a frequency sweep, a rough road |
| Speed | How fast the road passes (sets the frequencies a road gives) |
| Body frequency | The suspension spring, as the body's bounce frequency |
| Damping ratio ζ | The damper, as a share of the body's critical damping |

## What to look for

- **Frequency sweep** (preset): the dots follow the curves; the body
  shakes most near 1.2 Hz and the tyre's load swings most near 12 Hz. On a
  1 cm road the tyre leaves it near the wheel hop (its load passes zero).
- **Rough road at 80 km/h** (preset): body 1.42 m/s² RMS, tyre load
  ±23.9%, travel 11.8 mm. Soft (ζ 0.1): 1.35 m/s², ±36.1%, 20.1 mm. Hard
  (ζ 0.7): 1.95 m/s², ±23.1%, 7.7 mm.
- **Bump at 50 km/h**: the body peaks at 1.5 g with ζ 0.3, 0.9 g with ζ 0.1
  (which then rings on) and 2.2 g with ζ 0.7.

## Limits

- Linear springs and dampers; real dampers are stiffer in bump than in
  rebound and the springs end on bump stops.
- The tyre is a point on the road: it rolls over a short bump as a real
  tyre's patch, 0.15 m long, would not.

## References

- Thomas D. Gillespie, *Fundamentals of Vehicle Dynamics*, SAE (1992),
  chapter 5.
- J. Y. Wong, *Theory of Ground Vehicles*, 4th edition, Wiley (2008),
  chapter 7, on vehicle ride.
