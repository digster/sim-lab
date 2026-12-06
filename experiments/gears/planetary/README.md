# Planetary Gear Set

A sun gear, planets on a carrier, and a ring gear with internal teeth: one
compact set that gives a reduction, an overdrive, reverse or direct drive
depending on which member is held and which is driven. The building block
of automatic gearboxes, and of hybrid cars' power-split drives.

## The idea

Three members can turn: the **sun**, the **carrier** (holding the
planets' axles) and the **ring**. Seen from the carrier, the set is an
ordinary gear train (sun → planet → ring, the ring turning backwards
zs / zr as fast as the sun), which gives one equation for their speeds
(Willis, 1841):

    zs ωs + zr ωr = (zs + zr) ωc

Two speeds fix the third. Holding a member sets its speed to zero:

| Driven | Held | Output | Ratio (sun 30, ring 72) |
|--------|------|--------|-------------------------|
| Sun | Ring | Carrier | 1 + zr / zs = 3.400 (a strong reduction) |
| Carrier | Ring | Sun | 0.294 (overdrive) |
| Ring | Sun | Carrier | 1 + zs / zr = 1.417 |
| Carrier | Sun | Ring | 0.706 (overdrive) |
| Sun | Carrier | Ring | −zr / zs = −2.400 (reverse) |
| Two locked | | All | 1 (direct drive) |

The planets share the load, so one tooth force F acts at the sun and at
the ring, giving torques in a fixed proportion, Ts : Tr : Tc =
zs : zr : −(zs + zr), and power balances (Ts ωs + Tr ωr + Tc ωc = 0).

**Power split.** Drive two members at once and the third's speed is set
by both. Toyota's hybrids put the engine on the carrier, a generator on
the sun and the wheels on the ring: the generator's speed sets the gear
ratio continuously, and the engine can turn at its best speed while the
car is stopped (the generator then turns fastest) or cruising.

**The lever analogy** (Benford and Leising, 1981) draws the set as a lever
with the sun, carrier and ring at distances zr and zs apart. Draw each
member's speed as an arrow sideways from its point: the three tips always
lie on a straight line, which makes any arrangement readable at a glance.

## How it works

[`model.ts`](model.ts) solves Willis's equation for the output, then the
torques in proportion. [`main.ts`](main.ts) draws the set face on with
involute teeth ([`../shared/involute.ts`](../shared/involute.ts)): the ring
is a disc with an internal outline cut out, each planet's angle follows
from the sun's where it stands (`meshExternal`), and the ring's from
Willis's equation with the constant that meshes it with the planets. With
three planets they must sit at whole numbers of teeth apart, so
(zs + zr) / 3 must be a whole number; the sun sizes offered (18, 24, 30,
36 with a 72-tooth ring) all are.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Arrangement | What is driven, held and taken off (seven, including the power split) |
| Sun teeth | 18 to 36 with a 72-tooth ring: smaller suns, larger ratios |
| Input speed, Input torque | For the table |
| Generator speed | The power split's sun speed: it sets the ring's (the wheels') speed |

Presets: **Reverse**, and **Hybrid: car stopped, engine charging** (the
engine at 1200 rpm, the generator at 4080 rpm, the ring still).

## What to look for

- The **table**: speeds, torques (from outside: input positive, load
  negative, the held member's the reaction that holds it) and power, which
  always adds to zero; the held member carries torque but no power.
- With the sun held, a smaller ratio (1.417) than with the ring held
  (3.400): the ring is the larger gear.
- **Reverse**: the carrier held makes the set an ordinary train with the
  planets as idlers, and the ring turns backwards.
- **The power split**: move the generator's speed and watch the ring (the
  car) speed up, stop (the preset) and even reverse with the engine's
  speed unchanged. At 2000 rpm on the generator and 1500 on the engine,
  the ring turns at 1292 rpm and the generator takes 7.9 kW of the
  engine's 23.6 kW.

The tests check Willis's equation, torque and power balance for every
arrangement, the textbook ratios, and that all three planets mesh with sun
and ring at once for every sun size.

## Limits

- One simple set; automatic gearboxes chain several (Simpson, Ravigneaux
  and Lepelletier sets) with clutches and brakes choosing members.
- No losses, no inertia: the speeds and torques are steady ones.

## References

- Howard L. Benford and Maurice B. Leising, "The Lever Analogy: A New Tool
  in Transmission Analysis", SAE 810102 (1981).
- Harald Naunheimer, Bernd Bertsche, Joachim Ryborz and Wolfgang Novak,
  *Automotive Transmissions*, 2nd edition, Springer (2011), section on
  planetary gear sets.
- Robert Willis, *Principles of Mechanism*, John W. Parker (1841).
