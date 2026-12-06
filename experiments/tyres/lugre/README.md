# LuGre Friction

A friction model with a state: one average bristle whose twist carries the
force before anything slides. It holds a parked car perfectly still where
slip formulas let it creep, and, with friction that falls with sliding
speed, it makes a towed car stick and slip.

## The idea

The other models give the force from the slip alone. At rest that breaks
down: the slip divides by the speed. A simulation has to cap the
division somewhere (a "speed floor"), and then friction near rest behaves
like a stiff damper: it can only resist a load while the car moves. A
parked car on a slope creeps.

LuGre (Lund and Grenoble, Canudas de Wit, Olsson, Åström and Lischinsky,
1995) gives the contact an internal state instead: z, the average twist
of the surface's bristles. It changes only while the surfaces slide past
each other:

    dz/dt = w − (σ0 |w| / g(|w|)) z
    F / Fn = σ0 z + σ1 dz/dt + σ2 w
    g(v) = μc + (μs − μc) e^(−√(|v| / vs))

with w the sliding speed. With no sliding, z holds its value and the
twisted bristles hold the load: **static friction**, up to μs, with no
motion at all. Push harder and z cannot grow past g/σ0: the surfaces slide
with friction g(w), μs at the start of sliding and falling towards μc as
the sliding gets faster (the **Stribeck effect**). σ1 damps the bristles,
σ2 is viscous friction.

**On a rolling tyre** (Canudas de Wit et al., 2003) rolling carries
twisted bristles out of the patch and fresh ones in, which adds
−κ0 |ωR| z to dz/dt. κ0 is chosen for the one average bristle to give the
same steady force as a whole patch of length L of them: g·h, with
h = 1 − (1 − e^(−x))/x and x = σ0 L |w| / (|ωR| g). At small slip the
slope is σ0 L/2, the same as the other models'; at large slip the whole
patch slides and the force is g of the sliding speed.

## How it works

[`model.ts`](model.ts): `Bristles` steps z exactly for inputs held over a
1 ms step, the rolling rate κ0 from the 2003 paper's matching condition
(`rollingRate`), and `lugreSteady` the settled force (the curves).
[`scenes.ts`](scenes.ts) runs two cars side by side with their wheels
locked: one on LuGre's bristles, one on a plain slip formula (the Magic
Formula of v / max(|v|, 0.5 m/s), `slipFormulaFriction`), the way a simple
simulation would. Scenes run four times faster than real time.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Scene | The tyre on the rig, a car parked on a slope, or a car towed with its wheels locked |
| Sweep, Load, Road, Slip ratio while combining | The rig (see the [linear tyre](../linear/README.md#parameters)); the road sets μs |
| Rig road speed | The rig's speed: LuGre's curve, unlike the others, depends on it |
| Sliding / static friction | μc / μs |
| Stribeck speed | How fast friction falls from μs to μc as sliding speeds up |
| Bristle damping σ1 | Damps the twist (critical damping for the parked car is about 10 s/m) |
| Slope | The parked car's slope (rise per 100 m) |
| Towing speed | The truck's speed |

## What to look for

- **Parked on a 30% slope**: LuGre's car moves 1.6 mm as its bristles take
  up the load, then stops dead (0.00 mm/s). The slip formula's car creeps
  at 8.2 mm/s, half a metre a minute, for ever. Above 100% (tan θ > μs)
  both slide.
- **Towed: stick-slip** (preset): the truck pulls at 5 cm/s through an
  elastic rope. LuGre's car sticks while the rope's pull builds, lurches
  when it reaches static friction, and sticks again: the rope's force is a
  sawtooth between 8.1 and 12.6 kN. The slip formula's car follows the
  truck smoothly at 13.1 kN. This is the judder of a heavy object dragged
  across a floor, a squealing brake or a bowed violin string.
- **On the rig, a speed-dependent curve**: the peak lateral force at 4 kN
  of load is 3.42 kN at 1.5 m/s and 3.04 kN at 20 m/s. Faster sliding,
  less friction; no formula that depends on slip alone can show it.
- **Below static friction**: LuGre's tyre never quite reaches μs·Fz,
  because by the time the whole patch slides, it slides fast and friction
  has fallen towards μc. Its curve sits below the others near the limit.
- **A lag**: at walking pace (preset *Rig at walking pace*), hold a slip
  (press on the plot) and drag it quickly: the force follows over a
  fraction of a second, and a fast sweep traces a loop around the steady
  curve.

The tests check that LuGre holds on 30% and slides on 110%, that the slip
formula creeps, that towing makes a sawtooth only with LuGre, and that the
rig's dynamic force settles onto the steady curve.

## Limits

- One average bristle: the force's distribution over the patch (and so
  the aligning torque) is lost; the 2003 matching makes only the steady
  force right.
- The same friction law in every direction, and constant parameters: σ0
  and κ0 are tied to a slip stiffness of 19 per newton.
- At very high sliding speeds σ1 can over-damp; the papers make it fade
  with speed, which this version does not.

## References

- Carlos Canudas de Wit, Henrik Olsson, Karl Johan Åström and Pablo
  Lischinsky, "A New Model for Control of Systems with Friction", IEEE
  Transactions on Automatic Control 40 (1995).
- Carlos Canudas de Wit, Panagiotis Tsiotras, Efstathios Velenis, Michel
  Basset and Gérard Gissinger, "Dynamic Friction Models for Road/Tire
  Longitudinal Interaction", Vehicle System Dynamics 39 (2003).
- Karl Johan Åström and Carlos Canudas de Wit, "Revisiting the LuGre
  Friction Model", IEEE Control Systems Magazine 28 (2008).
