# Layshaft Gearbox

A five-speed manual gearbox of the classic rear-wheel-drive layout, cut
open, with the engine, clutch and car around it. Every gear is always in
mesh; changing gear means locking a different free-spinning gear to the
output shaft, after the synchroniser has matched their speeds.

## The idea

- **Input shaft** (from the clutch, turning with the engine) and **output
  shaft** (to the wheels) lie on one line; the **layshaft** runs beside
  them. A constant-mesh pair (23 and 33 teeth) means the layshaft always
  turns when the input shaft does, 1.435 times slower and the other way.
- Each speed has a pair: a gear fixed to the layshaft, always meshed with
  a gear that **spins freely** on the output shaft. Most of the time,
  those gears are just turning, each at its own speed.
- A **synchroniser sleeve**, splined to the output shaft between two free
  gears, slides onto the chosen gear's **dog teeth** and locks it to the
  shaft. Power then flows input → constant-mesh pair → layshaft → chosen
  pair → output.
- **Fourth** locks the input shaft straight to the output (direct drive,
  ratio 1). **Reverse** adds a third gear, the **idler**, between the
  layshaft and the output, which turns the output the other way.

**Synchromesh.** The dog teeth only slide in when gear and shaft turn at
the same speed. Before they touch, the sleeve presses a cone clutch
against the gear: its friction speeds the gear up or slows it down, and
with it the layshaft, the input shaft and the clutch disc. That is why the
clutch must be down to change gear (the cone cannot change the engine's
speed), and why the change takes a fraction of a second. Without
synchromesh (a crash gearbox), the driver matches the speeds:
**double-declutching** (clutch up in neutral, blip the throttle, clutch
down, select) on the way down, waiting a moment on the way up.

## How it works

[`model.ts`](model.ts): the gear pairs and their ratios; an engine (torque
curve, idle governor, rev limiter, friction); a clutch that locks when it
can carry what locking needs and slips at its capacity otherwise; the
input shaft's inertia; the car as an inertia on the output shaft, with
drag and rolling resistance; the synchroniser as 20 N m on the input
shaft while a gear is pending, engaging once the speeds are within 3 rad/s
(dogs alone: within 8 rad/s). [`driver.ts`](driver.ts) is the script and
the keys. [`main.ts`](main.ts) draws the box in section, gears at their
pitch diameters, striped to show them turning (40 times slower than
life).

## Parameters and keys

| Parameter | Effect |
|-----------|--------|
| Synchromesh | Off for a crash gearbox: the dogs grind until the speeds match |

Keys: **1–5** and **R** choose a gear (or click the gate), **N** neutral,
**C** (or Shift) holds the clutch down, **W** throttle, **S** brake;
**Backspace** gives the car back to the script. Any of them takes over.

## What to look for

- **The ratios**: 3.59, 2.22, 1.43, 1.00 and 0.86, reverse −3.83 (with a
  3.9 final drive, 57, 92, 142, 204 and 237 km/h at 6800 rpm).
- **The power path**: in fourth, the layshaft spins but carries nothing.
- **Synchronising**: the script's changes up take 75–210 ms (first to
  second longest, since its speeds are furthest apart), its changes down
  33–103 ms, the input shaft spinning up instead of slowing.
- **Forget the clutch**: select a gear with the clutch up and the panel
  says so: the cone cannot change the engine's speed.
- **No synchromesh** (preset): change up straight away and the teeth grind
  (the sleeve and the knob turn red) until the input shaft has slowed to
  the new gear's speed. Change down and you must double-declutch.
- **Reverse** has no synchroniser here (nor in many gearboxes): stop, press
  the clutch and select R at once and it grinds, because the input shaft
  is still spinning; it goes in once the shaft has stopped (3.4 s from
  idle speed).

The tests check the ratios in every gear, that the script reaches fifth
with each change synchronised in under 0.3 s, that a crash box grinds and
then engages, and that reverse waits for the input shaft to stop.

## Limits

- One gear per pair drawn from the side; real boxes use helical gears and
  pack the pairs differently.
- No engine stall (an anti-stall slips the clutch below 500 rpm; see
  [Transmissions](../../transmissions/README.md) for a manual that stalls),
  no gear whine, no shift forks or detents.

## References

- Harald Naunheimer, Bernd Bertsche, Joachim Ryborz and Wolfgang Novak,
  *Automotive Transmissions*, 2nd edition, Springer (2011), chapter 6 on
  manual gearboxes and synchronisers.
- Heinz Heisler, *Advanced Vehicle Technology*, 2nd edition,
  Butterworth-Heinemann (2002), the gearbox chapter.
