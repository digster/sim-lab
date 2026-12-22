# The Forge

A block of hot steel under a hammer, between rolls, in dies, pushed through a
hole, or over a torch. A grid is printed on it, and what becomes of the grid
tells where the metal went.

## The idea

Forged metal can end up three times as long as it was, folded and stuck to
itself. A mesh drawn on it would tangle. The **material point method** splits
the work: points carry everything that belongs to the metal (mass, speed,
stress, heat, how much it has flowed), and a plain grid does the sums. Every
step the points give their momentum to the grid, the grid moves, the points
read off how, and the grid is thrown away.

## How it works

[`flow.ts`](flow.ts), some 3,500 points on a grid of 2.5 mm:

1. **To the grid.** Each point spreads its mass and momentum over nine nodes,
   with the push of its stress.
2. **On the grid.** Tools are asked at every node (`Tool.near`): metal may not
   move into one, and sliding along one is slowed by rubbing (Coulomb's law).
   What that takes is the force on the tool.
3. **Back.** Points take the grid's speed, and how it varies across them, which
   says how each is being stretched and turned.
4. **Stress.** Elastic at first; whatever is beyond the yield stress at the
   point's temperature is cut back to it (**von Mises**), and the cut is
   plastic flow. Nine tenths of the work turns to heat.
5. **Heat** (`heat`), once a frame, on the same grid: it spreads, glows away
   from bare faces and is drunk by cold tools.

[`scenes.ts`](scenes.ts) has the five sets of tools.

## Parameters and controls

| | |
|---|---|
| Tools | Which of the five |
| Metal, Heated to | Strength falls from whole at 400 °C to 2% at 1100 °C |
| How hard it is worked | Depth of blow, gap between rolls, size of the hole |
| Rubbing on the tools | Rolls need it, dies would rather not |
| Colour | Heat; how much it has flowed; stress |
| Drag | Aim the hammer and hold to press |
| Shift-drag, T, R | Torch; turn the piece over; fresh metal |

## What to look for

- **Hot and cold.** The same blows take 18 tonnes at 1100 °C and 140 at 20 °C.
- **A barrel.** Under a wide tool the middle of the block spreads and its
  faces, held by rubbing, do not. The printed lines bow, and the wedge of
  metal under the tool hardly deforms at all.
- **Rolls pull the slab in** only if they rub enough. With *Rolls that cannot
  grip* it stops at the gap and is only squeezed.
- **Dies.** The load stays low while metal runs into the hollows and shoots up
  (to 66 tonnes) when the last corners fill and the rest squeezes out as
  flash.
- **Extrusion.** The middle runs ahead of the skin: straight lines come out as
  arrows.
- **Torch.** Metal goes from sagging to dripping within a hundred degrees.

## Limits

- Two dimensions: the metal cannot spread towards you.
- It is made softer against its own stiffness than it is (about 25 times), so
  that sound is slow and steps can be long. The shape it takes hardly depends
  on that; its springing back does.
- A grid adds some stickiness of its own. Pressed without rubbing, hot metal
  pushes back 1.6 to 1.9 times what theory asks, part of it hardening and
  part of it this. Real hot metal also resists more the faster it is worked.
- What touches, sticks: a fold welds itself shut.

## References

- Deborah Sulsky, Zhen Chen and Howard Schreyer, "A particle method for
  history-dependent materials", Computer Methods in Applied Mechanics and
  Engineering 118 (1994).
- Yuanming Hu et al., "A Moving Least Squares Material Point Method with
  Displacement Discontinuity and Two-Way Rigid Body Coupling", SIGGRAPH
  (2018).
- Taylan Altan, Gracious Ngaile and Gangshu Shen (eds.), *Cold and Hot
  Forging* (2005).
