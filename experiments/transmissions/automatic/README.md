# Torque-Converter Automatic

Six planetary gears behind a torque converter: oil joins the engine to the
gearbox, gears change clutch to clutch without breaking the drive, and a
lock-up clutch takes over at a cruise.

## The idea

**The torque converter** replaces the clutch with oil. The engine turns a
pump that flings oil at a turbine on the gearbox's input; a stator between
them, held by a one-way clutch, turns the returning oil so that it pushes
the turbine again. So while the turbine turns slower than the pump, the
turbine's torque is the pump's times a **torque ratio**, 2 at stall (the
turbine held still), falling to 1 at the **coupling point** (here a speed
ratio of 0.85). The pump absorbs (n / K)² for engine speed n (rpm), the
capacity factor K about 140 at stall and rising as the turbine catches up.
So at rest in Drive the idling engine drives the oil and the car
**creeps**; flooring it, the engine flares to the converter's **stall
speed**, where its torque equals what the pump absorbs, and the doubled
torque pulls the car away.

**Clutch-to-clutch changes.** The gears are planetary sets (see the
[Planetary Gear Set](../../gears/planetary/README.md)) whose members clutches
and brakes hold. Changing gear, one clutch (off-going) releases while
another (on-coming) applies. First the on-coming one takes over the
torque as the off-going one lets go (the **torque phase**; held together
too hard, they fight and pull the car back); then it slips the turbine
down to the new gear's speed (the **inertia phase**), while the engine's
ignition is retarded to cut its torque, so its spinning energy, not a jolt,
does the synchronising.

**Lock-up.** The converter always slips a little, which wastes fuel, so in
third and above, over 50 km/h, a lock-up clutch joins pump and turbine.

## How it works

[`model.ts`](model.ts): ratios 4.17, 2.34, 1.52, 1.14, 0.87, 0.69 and a
3.15 final drive, 93% efficient. In gear, the turbine and wheels are one
body, driven by the converter's turbine torque and the lock-up clutch (the
shared clutch solver). While changing, the turbine is its own body,
handing over between the two clutches' ratios. The schedule changes up at
1800 rpm plus 4600 rpm times the throttle (and near the limiter, when the
converter's slip would hold the turbine below that), down at 1100 plus
1800 times the throttle, and waits 0.8 s after each change so it does not
hunt. The converter is `converter` in
[`../shared/powertrain.ts`](../shared/powertrain.ts).

## Parameters and keys

| Parameter | Effect |
|-----------|--------|
| Road | The grip the launch is limited by |

Keys: **W** throttle, **S** brake; **R** gives the car back to the script.

## What to look for

- **0–100 km/h in 7.81 s**, 3.53 s to 60 km/h: as quick as the manual off
  the line (the converter multiplies the torque where the manual slips its
  clutch), slower to 100 km/h (the converter's slip until lock-up, and 93%
  efficiency).
- **No gap in the drive** at changes: the force dips briefly instead of
  falling to zero.
- **The converter link**: blue (through oil) with its torque ratio, then
  green when locked up above 50 km/h in third.
- **The diagram**: the first gear's arch climbs steeply towards rest,
  where the converter doubles the torque.
- **Creep**: take over and press nothing: the car creeps at 5.7 km/h with
  the engine at idle.

## Limits

- One converter characteristic, fitted to the textbook shape rather than
  a measured converter; little torque passes when coasting unlocked.
- Shift quality is metered by rule, not by the hydraulic valves that do it.

## References

- Harald Naunheimer, Bernd Bertsche, Joachim Ryborz and Wolfgang Novak,
  *Automotive Transmissions*, 2nd edition, Springer (2011), on torque
  converters and automatic gearboxes.
- Lino Guzzella and Antonio Sciarretta, *Vehicle Propulsion Systems*, 3rd
  edition, Springer (2013), the torque converter model.
