# CVT

A continuously variable transmission: no gears, a ratio that slides
smoothly from 2.4 to 0.4. At full throttle it holds the engine at the speed
of its peak power while the car gathers speed.

## The idea

In a belt CVT a steel belt (pushed, not pulled, in the Van Doorne design)
runs between two pulleys, each two cones that move apart or together. As
one pulley's cones close, its belt runs at a larger diameter while the
other's opens: the ratio changes continuously.

A gearbox can only offer the engine a few speeds for each road speed; a
CVT can choose any. So the controller chooses the engine's speed first (at
full throttle, 6390 rpm, where this engine makes its 150 kW; at light
throttle, low, where it uses least fuel) and sets the ratio to hold it
there. The force at the wheels then follows the constant-power hyperbola,
F = P / v, which the gears' arches only step under. The price is
efficiency: the belt and the pump that clamps it cost more than gears
(88% here against 95% for the manual). A wet clutch starts the car, its
grip rising with the engine's speed.

## How it works

[`model.ts`](model.ts): `targetSpeed` turns the throttle into an engine
speed; each step the ratio moves towards the one that would put the engine
there (target over wheel speed times the 5.4 final drive), at most 1.5 a
second, within 2.4 to 0.4. The launch clutch is the shared clutch solver
at the variator's current ratio. The ratio is fixed at its lowest until
the clutch has locked, and can only start to rise once the car is fast
enough for the engine to reach its target at that ratio.

## Parameters and keys

| Parameter | Effect |
|-----------|--------|
| Road | The grip the launch is limited by |

Keys: **W** throttle, **S** brake; **R** gives the car back to the script.

## What to look for

- **0–100 km/h in 6.91 s**: the quickest of the engines (just ahead of the
  dual-clutch), despite losing 12% to the belt, because from about 60 km/h
  the engine never leaves its peak
  power (the tests check it stays within 100 rpm of 6390 rpm until the
  ratio runs out).
- **The tachometer**: once the launch is over, the needle stops moving
  while the speed climbs.
- **The diagram**: one curve, rising from the launch to the hyperbola and
  following it.
- **Creep**: 7.4 km/h at idle, from the launch clutch.

## Limits

- The variator's own dynamics (belt slip, clamping, response time) are one
  rate limit; no drivability tuning (the "rubber band" feel real CVTs hide
  with stepped modes).
- The launch clutch stands in for the torque converter many CVTs use.

## References

- Harald Naunheimer, Bernd Bertsche, Joachim Ryborz and Wolfgang Novak,
  *Automotive Transmissions*, 2nd edition, Springer (2011), on continuously
  variable transmissions.
