# Potential Flow

The textbook solution for an ideal fluid, worked out exactly at every
pixel: lift, pressure and streamlines, but no drag and no wake.

## The idea

An **ideal fluid** has no viscosity. If it also starts without rotation, it
never rotates, and its velocity is the gradient of a potential. In two
dimensions potential and stream function combine into one **complex
potential** `W(z) = φ + iψ`, whose derivative is the velocity:
`dW/dz = u − iv`. Flows add: a uniform stream, plus a doublet (which makes
a circle a streamline), plus a vortex of circulation `Γ`, give the flow
round a circle of radius `R` centred at `μ`, in a stream `U` at angle `α`:

```
W(ζ) = U ((ζ − μ) e^{−iα} + R² e^{iα} / (ζ − μ)) + (iΓ / 2π) log(ζ − μ)
```

**Conformal mapping** carries that flow to other shapes. The **Joukowski
transform** `z = ζ + c²/ζ` maps a circle through `ζ = c` onto an airfoil
(offsetting the circle's centre gives it thickness and camber), or, for a
circle centred at 0 of radius `c`, onto a flat plate. The velocity follows:
`dW/dz = (dW/dζ) / (1 − c²/ζ²)`.

For a cylinder any circulation is allowed: spinning it adds circulation
and deflects the flow (the **Magnus effect**). An airfoil's sharp trailing
edge allows only one: the flow must leave the edge smoothly, the **Kutta
condition**, which gives `Γ = 4πUR sin(α + β)` (β the trailing edge's
angle seen from the circle's centre). The **lift** per unit span is then
`ρUΓ` (the Kutta-Joukowski theorem), growing with the angle of attack.

## How it works

All in [`flow.frag`](flow.frag), with the obstacle and complex arithmetic
in [`../shared/tunnel.glsl`](../shared/tunnel.glsl):

1. Take the pixel into the obstacle's frame (turned by the angle of attack)
   and find its preimage `ζ` outside the circle (`preimage`).
2. Evaluate `W` and `dW/dζ`, divide by `dz/dζ`, turn the velocity back.
3. Draw contours of `ψ` (streamlines, a pixel wide at any zoom), dashes
   moving along them with `φ` and time, and, by *View*, the speed or the
   pressure coefficient from Bernoulli, `Cp = 1 − |v|²/U²` (red above the
   free stream's pressure, blue below).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Obstacle | Cylinder, airfoil or flat plate |
| Angle of attack | The airfoil's or plate's tilt to the stream |
| Cylinder spin | The cylinder's circulation (1: the two stagnation points meet at the bottom) |
| View | Streamlines, speed, or pressure |

## What to look for

- **No wake, no drag.** The streamlines close up behind the cylinder as
  they opened in front, and the pressure in front and behind is the same:
  the net force along the stream is exactly zero, d'Alembert's paradox
  (1752). Compare with the two simulations.
- **Lift.** Airfoil, *View: Pressure*: low pressure (blue) over the top,
  high (red) at the nose where the flow stops.
- **Never stalls.** *Airfoil, steep*: at 20° the flow still follows the
  wing; real wings stall around 15°.
- **Magnus.** *Spinning cylinder*: streamlines pulled round the spinning
  side; the low pressure there lifts it.

## Limits

- Inviscid and irrotational by construction: no boundary layer,
  separation, wake, drag or stall.
- The Joukowski airfoil has a cusped trailing edge, unlike real airfoils.

## References

- John D. Anderson Jr., *Fundamentals of Aerodynamics* (6th ed., 2017),
  sections 3.13–3.17 and 4.5.
- L. M. Milne-Thomson, *Theoretical Hydrodynamics* (5th ed., 1968).
