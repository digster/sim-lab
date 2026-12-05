# Draining Film

A bubble whose film is simulated: it drains, swirls, thins at the top
through every colour to black, and pops. Then a new one is blown.

## The idea

The film's thickness `h` lives on the sphere, in a latitude-longitude map,
and changes for four reasons:

- **Drainage.** Gravity pulls the water in the film down along the sphere.
  A thin viscous sheet drains at a speed that grows with the square of its
  thickness and with the slope: at latitude `φ`, `v = −k h² cos φ`
  (northwards). Where that flow spreads out, the film thins; for a slowly
  varying film that gives `∂h/∂t = −2k h³ sin φ`, fastest at the top, and
  slowing down as the film gets thin (thinner films drain much more
  slowly, which is why bubbles last as long as they do).
- **Swirls.** Real films are stirred by tiny air currents and temperature
  differences. Here a slowly changing **curl noise** field (the swirling
  flow of a noise potential, which neither spreads nor gathers the film)
  carries the colours round.
- **Your breath.** Pressing on the bubble adds a vortex around that point,
  which dies away over about two seconds.
- **Evaporation** thins it everywhere, slowly.

The thickness and the stirring flow are carried along the total flow by
**semi-Lagrangian advection**: each texel looks back along the flow to
where its film came from.

When the film near the top has thinned below *Pops below* (black film,
about 15 nm by default), the bubble pops; a moment later a new one is
blown, 1.2 µm thick, and swells to full size.

## How it works

Three passes (see the shader runtime's
[buffers](../../../docs/shader-runtime.md#buffers-shaders-that-keep-state)):

- [`life.frag`](life.frag), a 1×1 buffer: the bubble's age, and whether it
  has popped. It reads the film's mean thickness in a ring near the top
  (16 samples) as the previous step left it.
- [`film.frag`](film.frag), a 512×256 latitude-longitude map: thickness
  (micrometres) and the stirring flow. Drainage, swirls, breath and
  evaporation as above; a new bubble starts it over.
- [`bubble.frag`](bubble.frag), the image: as in
  [Static Film](../static-film/README.md), with the thickness read from the
  map at each point's latitude and longitude.

The drainage law's matching thickening at the bottom (`∝ h³`) runs away
within a second in this simple form, so only the thinning is applied and
the drained water just flows down with the advection: the film's total
water is not conserved.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Drainage | The drainage constant `k`: how fast gravity thins the top |
| Evaporation | How fast the film thins everywhere |
| Swirls | Strength of the curl-noise stirring |
| Pops below | The thickness near the top at which the bubble pops |
| Show | The bubble, or the film thickness (black 0, white 1000 nm) |

## What to look for

- **Colours stream down.** Bands of colour pour from the top to the bottom
  in plumes, the way real bubbles look in still air.
- **The top goes first.** Through the orders of colour, then pale gold,
  then dark. *Show: Film thickness* makes the drainage plain.
- **Blowing.** Press and hold on the bubble: the colours swirl round the
  spot.
- **Lifetimes.** At the defaults a bubble lasts about 27 seconds (measured
  headless: still whole at 26 s, a new one by 30 s); *Long-lived
  (glycerine)* lasts much longer, *Short-lived* about half as long (still
  whole at 13 s, its top near 30 nm).

## Limits

- The film's water is not conserved (see above), and its flow has no
  inertia apart from the breath's.
- The map squeezes near the poles, where drainage is calmest; flow there is
  clamped.
- The pop is instant: no rim retracting, no droplets.

## References

- Sadashige Ishida et al., "A Model for Soap Film Dynamics with Evolving
  Thickness", SIGGRAPH (2020).
- Cyril Isenberg, *The Science of Soap Films and Soap Bubbles* (1992),
  chapter 3 (drainage and thinning).
- Robert Bridson, *Fluid Simulation for Computer Graphics* (2nd ed., 2015):
  semi-Lagrangian advection and curl noise.
