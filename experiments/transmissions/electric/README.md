# Electric, One Gear

An electric motor on a single 9:1 reduction: no clutch and no gears,
because the motor's own torque curve is the one a gearbox is built to
imitate.

## The idea

An electric motor makes its full torque from a standstill, up to its
**base speed**, where torque times speed reaches its power limit; above it,
the inverter holds the power constant, so torque falls as 1 / speed. At
the wheels that is the constant-power hyperbola, F = P / v, from the
start: exactly the shape the tractive-force diagram asks for. So one
reduction, chosen so the motor's top speed (15,000 rpm) gives the car's
top speed, covers everything: 180 km/h here.

The car, its grip and the scripted driver are the same as the engines',
and the motor's power (150 kW) is the engine's peak; the difference is
where along the speed range that power is available.

## How it works

[`model.ts`](model.ts): the `Motor` of
[`../shared/powertrain.ts`](../shared/powertrain.ts) (310 N m to its base
speed, 150 kW above it, gentle regeneration when the pedal is up), rigidly
geared to the wheels: one body, its inertia the wheels' plus the motor's
times 81, 97% efficient.

## Parameters and keys

| Parameter | Effect |
|-----------|--------|
| Road | The grip the launch is limited by |

Keys: **W** throttle, **S** brake; **R** gives the car back to the script.

## What to look for

- **0–100 km/h in 5.80 s**, 1.1 s quicker than the quickest engine: full
  torque from rest (8.7 kN at the wheels, just under what the rear tyres
  can take), and the full 150 kW from 60 km/h on (the motor's base speed),
  with nothing to change.
- **The diagram**: one curve, flat (limited by the motor's torque) then on
  the hyperbola.
- **The chain**: just a motor and a reduction.

## Limits

- No battery: its voltage sag, heat and power limits would trim the
  constant power.
- One fixed reduction; some fast electric cars use two speeds to reach a
  higher top speed without giving up launch.

## References

- Lino Guzzella and Antonio Sciarretta, *Vehicle Propulsion Systems*, 3rd
  edition, Springer (2013), chapter on electric propulsion.
- Mehrdad Ehsani, Yimin Gao, Stefano Longo and Kambiz Ebrahimi, *Modern
  Electric, Hybrid Electric, and Fuel Cell Vehicles*, 3rd edition, CRC
  Press (2018), chapter on traction motor characteristics.
