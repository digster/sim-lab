# Half Car

One side of the car seen from the side: a body that can rise (heave) and
nod (pitch) on a front and a rear corner. The rear wheel meets each bump a
wheelbase after the front.

## The idea

With z the body's height at its centre of gravity, θ its pitch (nose up),
and a, b the centre of gravity's distances behind the front axle and
ahead of the rear, the corners are at z + a θ and z − b θ:

    M z̈ = −Ff − Fr,          I θ̈ = −a Ff + b Fr,
    muf z̈uf = Ff − kt (zuf − zr(x)),   mur z̈ur = Fr − kt (zur − zr(x − L))

each F a spring and damper force at its corner. Two facts follow.

- **The dynamic index** I / (M a b). If it is 1 (real cars are near it),
  the front and rear corners move independently, each a quarter car of
  mass M b / L and M a / L; the body's two modes have their nodes at the
  axles. Below 1, a bump at the front also moves the rear.
- **Olley's rule** (Maurice Olley, 1930s). The front meets a bump first
  and starts to bounce; the rear follows L / v later. If the rear's ride
  frequency is higher, it catches up in phase, and the two move together:
  bounce, which passengers barely notice. If the rear is softer it falls
  further behind and the car pitches. So: front softer than rear.

## How it works

[`model.ts`](model.ts): the four equations, integrated with fourth-order
Runge-Kutta at 0.5 ms; the body modes from the 2 × 2 eigenproblem with the
tyres in series. [`main.ts`](main.ts) draws the car over the shared roads
([`../shared/road.ts`](../shared/road.ts)) with the last 4 s of pitch and of
each corner's acceleration.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Road, Speed | As the [quarter car](../quarter-car/README.md) |
| Front, rear ride frequency | Each axle's springs, as its corner's bounce frequency |
| Damping ratio ζ | Both axles' dampers |
| Dynamic index | The pitch inertia as a share of M a b |

Presets: **Rear softer** (against Olley: 1.3 Hz front, 1.1 Hz rear),
**Rough road at 80 km/h**, **Dynamic index 0.7**.

## What to look for

- **Bump at 50 km/h**: the front corner's trace, then the rear's 0.19 s
  later; after the rear wheel has passed, the body pitches up to 0.56°
  with Olley's frequencies (1.1 / 1.3 Hz), 0.66° with both at 1.2 Hz and
  0.76° reversed.
- **Rough road at 80 km/h**: pitch rate 1.69°/s RMS with Olley's
  frequencies, 2.00 with both equal, 2.46 reversed; the body's heave hardly
  changes (1.06 against 1.02 m/s²).
- The panel's **body modes**: with a dynamic index of 1, nodes at the
  axles (each axle on its own); lower it and the nodes move in.

## Limits

- No anti-dive or anti-squat geometry: braking and accelerating do not
  pitch the car here.
- Rigid body, linear springs and dampers.

## References

- Maurice Olley, "Independent Wheel Suspension: Its Whys and Wherefores",
  *SAE Journal* 34 (1934).
- Thomas D. Gillespie, *Fundamentals of Vehicle Dynamics*, SAE (1992),
  chapter 5, on pitch and bounce.
