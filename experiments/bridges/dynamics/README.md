# Bridge in Motion

Joints with weight, members as springs, lorries on wheels. The bridge
bounces, and when it breaks, it breaks in milliseconds.

## The idea

In [Forces at Rest](../statics/README.md) loads arrive politely. Real ones
move, and a bridge is a spring with a weight on it: it has a note of its
own (this truss swings about three and a half times a second). A load that
comes and goes in time with that note builds the swing up. And when a member
snaps, the energy it held is let go at once and its neighbours are loaded
with a jolt, up to twice what they would carry at rest.

## How it works

[`../shared/fall.ts`](../shared/fall.ts), a step of an eighth of a
millisecond:

1. Every member pulls or pushes its two joints by `k (l − L)`, with a little
   damping. The steps are that short because sound crosses a steel member in
   under a millisecond, and a step must be shorter than that.
2. Every vehicle is a rigid body on wheels with springs and dampers. Each
   wheel finds the piece of road under it and pushes; the engine pushes back
   along the road to keep its speed.
3. Joints and bodies move (semi-implicit Euler).
4. A member past its strength comes off its joints and falls as a loose bar.
   If it was road, wheels fall through the gap.

A test hangs the bridge at rest and finds the forces the stiffness method
gives, to 3%.

## Parameters and controls

| | |
|---|---|
| Bridge, Members' steel, Each vehicle heavier | As in [Forces at Rest](../statics/README.md) |
| Speed | How fast the traffic goes |
| Dip at every joint of the road | Wheels take a knock every 3 m |
| Slow motion, Slow motion once it breaks | |
| Shift-click a member | Cuts it while the bridge stands |

## What to look for

- **The road's middle** keeps swinging after the lorry has gone.
- **Bumps at the wrong speed.** On a smooth road speed hardly matters: the
  16 t lorry works the truss to 48% at walking pace and at 90 km/h. With
  dips of 50 mm every 3 m it is 53% at 4 m/s, 64% at 14 m/s, and back to 50%
  at 25 m/s, when the knocks come too fast to follow.
- **How long it takes.** The counter at the top gives the time from the first
  break to the last. The second member often goes within a hundredth of a
  second of the first; the rest follow as it folds.
- **Cut one member** of the Warren truss and it falls, whichever it is.
  Cut any one stay of the cable-stayed bridge and it stands.

## Limits

- Struts that buckle go at once; real ones fold and keep a little strength.
- Loose bars pass through each other and through the vehicles.

## References

- Ladislav Frýba, *Vibration of Solids and Structures under Moving Loads*
  (3rd ed., 1999).
- Uwe Starossek, *Progressive Collapse of Structures* (2009).
