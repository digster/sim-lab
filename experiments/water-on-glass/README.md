# Water on Glass

Rain and condensation on a window at night. The street behind is out of
focus, the glass in front is sharp, and every drop on it is a small lens.
Three ways to get the water there: worked out afresh every frame, simulated
on a grid, and condensed out of the air for you to wipe away.

## The problem

Water on a vertical pane does three things worth drawing:

- **Drops sit, then slide.** A small drop is pinned by the glass (contact
  angle hysteresis: its front and back edges meet the glass at different
  angles, which holds it). Once a drop is heavy enough, gravity wins and
  it slides, stopping and starting, wandering sideways, and leaving a trail
  of tiny droplets behind it. A sliding drop that meets others swallows
  them, grows, and speeds up.
- **Drops are lenses.** Each one is a little cap of water. Seen through it,
  the street behind is bent: shrunk and turned upside down, with a dark
  rim where the surface is too steep for light to get through towards you.
- **Fog.** Warm, damp air on cold glass condenses into droplets far too
  small to see. They scatter light, so the glass turns milky; as they grow
  and merge they become visible and the glass clears between them. A
  drop's trail, or a finger, wipes them away.

The algorithms differ in how they decide where the water is; turning that
into a picture is the same for all three.

## The algorithms

All three share [`shared/window.glsl`](shared/window.glsl), which turns the
water's surface slope and the amount of fog into a colour, and the picture
of the street, [`shared/street.png`](shared/street.png), drawn by
[`shared/make_street.py`](shared/make_street.py) (procedural and seeded, so
it is the lab's own). The picture is a `[[shader.textures]]` entry: Sim Lab
uploads it with every mip level, so blurring it is one `textureLod`.

| Algorithm | How | Good at | Weak at |
|-----------|-----|---------|---------|
| [Procedural Drops](procedural-drops/README.md) | Every frame from time and a hash: drops sliding in grid cells, trails, still droplets | Cheap, looks right at a glance, any resolution | No memory: nothing merges, trails are scripted |
| [Simulated Drops](simulated-drops/README.md) | A grid of cells, one drop per cell; heavy drops move, leave residue, merge | Drops that really grow, merge and speed up; pour your own | Grid-sized drops; motion is cell by cell |
| [Condensation](condensation/README.md) | Each spot remembers how long ago it was wiped; fog's look follows its age | Wiping; fog growing back from haze to droplets | No running drops |

## What to look for

- **Lenses.** In any of them, set *Fog* to 0 and look into a large drop:
  the street lights in it are upside down, and the drop's edge is dark.
  *Refraction* scales the effect; at 0 the drops vanish into the glass.
- **Remembering.** Watch a big drop in Simulated Drops: it gathers the
  droplets in its way and visibly speeds up. In Procedural Drops a sliding
  drop passes droplets by (they disappear under its trail but it does not
  grow).
- **Sticky or slippery.** Simulated Drops' *Stickiness* is the mass a drop
  needs before it slides: *Slippery glass* drains in thin streams,
  *Sticky glass* holds big drops for a long time.
- **Fog has an age.** In Condensation, wipe a stroke and wait: the stroke
  hazes over first, then the haze turns into visible droplets. *Show: Fog
  age* shows the memory behind it.

## Further reading

- Pierre-Gilles de Gennes, Françoise Brochard-Wyart and David Quéré,
  *Capillarity and Wetting Phenomena* (2004): pinning, sliding and
  contact-angle hysteresis.
- Daniel Beysens, "Dew nucleation and growth", Comptes Rendus Physique
  (2006): how condensation droplets grow and coalesce.
- Pierre Rousseau, Vincent Jolivet and Djamchid Ghazanfarpour, "Realistic
  real-time rain rendering", Computers & Graphics (2006): drops as lenses.
- Huamin Wang, Peter J. Mucha and Greg Turk, "Water drops on surfaces",
  SIGGRAPH (2005).
