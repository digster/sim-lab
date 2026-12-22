# Evacuation

Everybody out, through a door that is not wide enough, by people with bodies.

## The idea

Dirk Helbing, Illés Farkas and Tamás Vicsek treated a crowd as physics. Each person is
moved by

- **what they want**: to walk to the exit at a certain speed;
- **not wanting to be crowded**: a push that grows quickly as others come near;
- **bodies**: where two touch they push back like stiff springs, and **rub**, so that one
  cannot slide past another.

In the open the third never matters. At a door it is everything. People press in from
all sides, shoulder locks against shoulder, and an **arch** forms across the opening, as
grain does in a funnel. Nobody gets out until it breaks. The harder they push, the
stronger the arch.

## How it works

[`crowd.ts`](crowd.ts), 200 steps a second, with Helbing's own numbers for a person of
80 kg.

- **The way out** (`survey`): from every quarter-metre square, how far it is to the nearest
  exit round walls and pillars, by Dijkstra's method. People go downhill. *Show the way
  out* draws it.
- **Forces** (`step`) between those within half a metre, found through a grid of squares.
- **Harm**: with *People can be hurt*, whoever is pressed by more than 1,600 newtons for each
  metre round their body for about a second falls, and lies there.

## Parameters and controls

| | |
|---|---|
| Place | A room with one door or two, or a block of a stadium's stand |
| Speed they want | 1.3 m/s is a walk, 5 a run |
| Width of a door | |
| A pillar before the door; click in the room | Stand pillars where you like |
| People can be hurt | |

## What to look for

180 people, one door 1.2 m wide, seconds until 175 are out:

| Speed they want (m/s) | 1 | 1.5 | 2 | 3 | 5 |
|---|---:|---:|---:|---:|---:|
| Seconds | 108 | 79 | **67** | 69 | 77 |

- **Faster is slower.** From 2 m/s on, wanting to go faster does not help, and then it
  costs time.
- **They come in bursts**: nobody, nobody, then three at once. That is the arch, forming
  and breaking.
- **Harm feeds on itself.** With people who can be hurt, at 1.5 m/s one in three runs has
  somebody hurt; at 3 m/s it is 33 of 180, and those lying at the door block it for the
  rest.
- **Doors.** Twice as wide takes 30 s instead of 79; two doors 49.
- **A stand** of 260 with two passages 1.8 m wide empties in 42 s at a walk.
- **A pillar before the door** is said to help, by taking the pressure off. Here it makes
  little difference (73 s against 76, less than runs differ among themselves). Try other
  places for it. In experiments with real people, too, the answer has been "sometimes".

## Limits

- Everybody wants the same speed, knows the nearest exit, and thinks only of that one. Real
  people go back for their coats, look for their children, and use the door they came in by.
- "Hurt" is one threshold for everyone.

## References

- Dirk Helbing, Illés Farkas and Tamás Vicsek, "Simulating dynamical features of escape
  panic", Nature 407 (2000).
- G. Keith Still, *Introduction to Crowd Science* (2014).
