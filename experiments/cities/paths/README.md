# Desire Paths

People cross a lawn, wear the grass, and prefer to walk where it is worn.

## The idea

You want to get from one gate to another. Straight is shortest; but the grass is wet, and over
there somebody has already trodden a path that goes roughly your way. So you give a little. By
doing so you tread it down further, and the next person gives a little more.

Grass grows back. A path that few use disappears; two paths side by side are more than people
can keep open, and one wins. What is left is a **compromise**: fewer and shorter paths in all
than if everybody went straight, at the price of a detour for each.

## How it works

[`ground.ts`](ground.ts):

- **Wear**: each footstep takes a share of the grass that is still there; everywhere it grows back
  a little each tick.
- **Lure**: how attractive a place is depends on the wear all round it, less the further off
  (`e^(−distance / notice)`). That sum over the whole lawn is done exactly in four runs along rows
  and columns.
- **Walking**: the way to the gate, plus the slope of the lure; never quite away from the gate.
  Round ponds they keep to one hand.

## Parameters and controls

| | |
|---|---|
| Lawn | Gates |
| How strongly worn ground draws them | 0: everyone goes straight |
| How far off they notice it | |
| Wear of a footstep, Grass grows back in | How many paths the traffic can keep open |
| Show | The lawn, or what draws them |
| Drag a gate; draw a pond; Shift-draw | |

## What to look for

150 people, 12,000 ticks:

| Draw | Three gates: bare squares, detour | Six gates: bare squares, detour |
|---:|---|---|
| 0 | 615, none | 1,584, none |
| 0.6 | 724, 9% | 1,635, 24% |
| 1.2 | 727, 23% | **1,309**, 39% |
| 2.4 | 693, 56% | 1,127, 57% |

- **First straight, then together.** In the first minute there are fifteen faint lines between
  six gates. Then neighbours merge, from the narrow ends inwards.
- **Junctions**: three paths meet at wide angles, somewhere in the middle of the grass where no
  gate is. Planners put crossings at right angles; walkers do not.
- **With three gates it does not pay.** Straight paths are as few as there can be.
- **Move a gate** and old paths live on for a while, though they now lead nowhere much.

## Limits

- People here all walk alone, at one speed, and pass through each other.
- The path keeps a certain width whatever the traffic.

## References

- Dirk Helbing, Joachim Keltsch and Péter Molnár, "Modelling the evolution of human trail
  systems", Nature 388 (1997).
- Dirk Helbing, Frank Schweitzer, Joachim Keltsch and Péter Molnár, "Active walker model for the
  formation of human and animal trail systems", Physical Review E 56 (1997).
