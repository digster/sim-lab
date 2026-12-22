# Flocking and Crowds

Starlings at dusk, herring in a bay, people at a door. Thousands move as if one
mind moved them, and each is minding only those beside it.

## The problem

There is no leader in a flock. Watch which bird is in front as it turns: it was in
the middle a moment ago. In 1987 Craig Reynolds, wanting birds for a film and not
wanting to draw them one by one, gave each three rules about its neighbours, and
the flock appeared by itself. Since then the question has turned round. Which rules
do *real* animals follow, and which people?

The answers differ. Birds fly at much the same speed, never touch, and turn
together. Fish may go round in a ring for hours. People want to be somewhere, have
bodies that jam in doorways, and, if there is room, look ahead and step aside.

## The algorithms

| Algorithm | Who | Each goes by | What comes of it |
|-----------|-----|--------------|------------------|
| [Murmuration](birds/README.md) | Birds, in 3D | Its nearest seven: apart, alike, together | A flock that splits and heals |
| [Schooling Fish](fish/README.md) | Fish | Three rings round it | A ball, a mill or a school |
| [Evacuation](evacuation/README.md) | A crowd that wants out | Where the door is, and who presses | Arches at doors; faster is slower |
| [Passing Without Bumping](avoidance/README.md) | People who see each other | Which velocities would lead to a bump | Everyone gets by |

## What to look for

- **Small changes, large ones.** A ring one body length wider makes a mill of a loose
  ball; a rule about seven neighbours rather than three metres keeps a flock whole
  when a falcon comes.
- **Pushing and foreseeing.** The people in the evacuation are pushed about by forces;
  those who pass without bumping choose. Try *Pushed apart* in the last one to see the
  difference on the same scene.

## Further reading

- Craig Reynolds, "Flocks, Herds, and Schools: A Distributed Behavioral Model",
  SIGGRAPH (1987): <https://www.red3d.com/cwr/boids/>.
- Tamás Vicsek and Anna Zafeiris, "Collective motion", Physics Reports 517 (2012).
- Dirk Helbing and Anders Johansson, "Pedestrian, Crowd and Evacuation Dynamics",
  Encyclopedia of Complexity and Systems Science (2009).
