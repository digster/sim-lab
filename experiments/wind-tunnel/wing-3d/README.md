# Wing in the Tunnel (3D)

A whole wing with ends to it, worked out the moment you move a slider:
lift, the drag that lift costs, and the two whirls it leaves behind.

## The idea

A wing seen from the side ([Potential Flow](../potential-flow/README.md))
has lift and no drag. A real one has tips, and the high pressure below leaks
round them to the low pressure above. The leak rolls up into a whirl behind
each tip, and between the two the air is left moving **down**. The wing
flies in air that it has itself set sinking, so its lift leans back a
little: that is **induced drag**, the price of lift. It is about half of an
airliner's drag in cruise.

The **vortex lattice method** finds all this without filling space with
cells. A sheet of small whirlwinds can stand in for a thin wing. Cover the
wing with rings of vortex of unknown strength; ask that no air passes
through the wing; solve. Every vortex left over at the back edge trails
downwind for ever, since a vortex cannot end in mid-air.

## How it works

[`vortices.ts`](vortices.ts):

- **Rings** (`build`): 4 panels along the chord, 28 across, crowded at the
  tips. Each ring sits a quarter of a panel back, and its condition is asked
  at three quarters, a choice that gives a flat plate exactly the right lift.
- **Winds** (`windAt`): the **Biot-Savart law**, straight piece by straight
  piece.
- **The equations** (`settle`): one a panel, 112 for one wing, solved
  directly. Two wings take turns until they agree.
- **The ground** is a mirror: a second wing upside down below it, so that no
  air crosses the plane between.
- **Push** (`loads`): on each piece of vortex, wind × strength.
- **The wake** (`rollUp`) is then let go: 25-odd threads carried by each
  other's winds, which is how the two whirls form.

Tests hold it to Prandtl's lifting line and to the induced drag of an
elliptical wing.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Angle of attack, Flap down | More lift, more whirl |
| Aspect ratio | Long and narrow wings leave weaker whirls for the same lift |
| Taper, Sweep, Twist | Where along the span the lift is carried |
| Ground, Height | The mirror below |
| Another wing, How far ahead | Fly in its wake, or beside it |
| Smoke, Wake's threads | How the wind is shown |

## What to look for

At 6°, straight, taper 0.6:

| Aspect ratio | Lift | Induced drag | Lift over it |
|---:|---:|---:|---:|
| 2 | 0.27 | 0.0106 | 26 |
| 8 | 0.50 | 0.0097 | 52 |
| 20 | 0.59 | 0.0055 | 107 |

(The panel in the corner adds a wing's skin friction, about 0.0095, so its
lift over drag is lower: 26 for the middle row.)

- **Ground effect.** Come down to a tenth of a half-span: lift 0.50 → 0.65,
  induced drag 0.0097 → 0.0059. The mirror's whirls blow up where the wing's
  own blow down.
- **Downforce loves the ground too.** Upside down with a flap, a racing
  car's wing pushes down with 1.07 far from the road and 2.73 at a tenth of
  a half-span.
- **Geese.** Straight behind another wing the lift falls by 38%: that is
  where the air sinks. Beside its tip the air rises, and the wing behind
  gains 16% and pays a tenth of the induced drag. Geese and, lately,
  airliners on trial fly there.
- **Where the tips let go.** With a flap down the strongest whirl leaves the
  flap's end, not the wing's.

## Limits

- No friction and no stall: the lift climbs in a straight line however far
  you tilt it, so the angle is kept below 14°.
- The wing is thin and the air does not compress.
- Another wing's wake is straight here; a real one sinks and rolls up on its
  way, which moves the best place to fly.

## References

- Ludwig Prandtl, "Tragflügeltheorie", Nachrichten der Gesellschaft der
  Wissenschaften zu Göttingen (1918).
- Joseph Katz and Allen Plotkin, *Low-Speed Aerodynamics* (2nd ed., 2001),
  chapter 12.
- P. B. S. Lissaman and Carl Shollenberger, "Formation Flight of Birds",
  Science 168 (1970).
