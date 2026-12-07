# Full Car in 3D

The whole car on four corners with an anti-roll bar across each axle,
driven along a road in 3D: it heaves, pitches and rolls, and leans out of
each bend.

## The idea

The body has three motions (heave z, pitch θ, roll φ) and each wheel its
own height. A corner at (xi, yi) from the centre of gravity sees the body
at z + xi θ + yi φ. An **anti-roll bar** is a torsion bar joining an
axle's two sides: when both rise together it turns freely, when one rises
and the other falls it twists and pushes them back together. It stiffens
roll without stiffening bounce.

In a bend the car's lateral acceleration ay acts at the centre of gravity,
h above the roll axis: a roll moment M h ay, and once rolled, its weight
adds M g h φ. The springs, bars and tyres resist it, in series:

    φ = M h ay / (Kφ − M g h),   Kφ = Σ axles (Ks Kt) / (Ks + Kt),
    Ks = k t² / 2 + kbar t²,  Kt = kt t² / 2

and each axle carries the share of the load moving across the car that it
has of the roll stiffness. That share is a handling tool: the axle that
takes more load transfer loses grip first (tyres grip less per newton
under more load), so a stiffer rear bar makes a car oversteer.

The car follows the road's centre line at a set speed (no tyre slip: this
is the ride, the handling is Vehicle Handling's).

## How it works

[`model.ts`](model.ts): fourteen states (three body motions and four wheels,
with their speeds), fourth-order Runge-Kutta at 0.5 ms, the roll moment
from v² κ of the road. [`view.ts`](view.ts) draws the road as a mesh of its
heights and the car in WebGL2, with a panel drawn on a small 2D canvas
shown as a texture; [`main.ts`](main.ts) builds the road's centre line from
its curvature and runs it.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Road | A twisting road (bends every 120 m, crests, patches), a steady 60 m bend, bumps under the left wheels |
| Speed | 70 km/h by default |
| Front, rear anti-roll bar | Each bar's stiffness, in N/m of wheel travel |
| Damping ratio ζ | All four dampers |

Presets: **Steady bend**, **No anti-roll bars**, **Bumps on one side** with
stiff bars and with none.

## What to look for

- **Steady bend** at 70 km/h (0.64 g): 3.05° of roll with the default bars
  (15 and 5 kN/m), exactly the formula's; 6.00° without bars, 1.45° with
  stiff ones (40 / 40). The panel's trace sits on the formula's line once
  the bend is steady.
- **Load transfer**: the front takes 59% of it with the default bars, 46%
  without bars, 30% with a soft front and stiff rear bar (5 / 30): always
  its share of the roll stiffness.
- **Bumps on one side**: with stiff bars the bump under the left wheels
  rolls the whole body more (3.25°/s RMS of roll rate against 2.25 with no
  bars): the bar carries it across.
- **Twisting road**: roll peaks at 3.0° with the default bars, 5.5° without.

## Limits

- No tyre slip: the car follows the road exactly, so roll does not change
  its path; the handling consequences are left to Vehicle Handling.
- The roll axis is fixed at ground level; real suspension geometry puts
  roll centres above it and moves them.

## References

- Thomas D. Gillespie, *Fundamentals of Vehicle Dynamics*, SAE (1992),
  chapter 6, on roll and load transfer in cornering.
- William F. Milliken and Douglas L. Milliken, *Race Car Vehicle
  Dynamics*, SAE (1995), on wheel loads and roll stiffness.
