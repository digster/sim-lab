# Game Car Physics

How driving games move their cars. A simulation of the car's physics
(Vehicle Handling, Drive Layouts) can afford anything; a game has a frame's
worth of time for everything else as well, must never blow up, and must
feel right in the hands of someone with a gamepad. Three models a game
might ship, from the simplest to the one most ship today, driven in 3D
round a circuit with hills, a jump, a banked end and a kerb.

## The problem

A car is a body on four wheels, but each wheel is itself a body, on a
spring, with a tyre whose grip depends on how it slips and how hard it is
pressed down. Games cut this down in different places:

- keep only what the player sees: where the car is, which way it points,
  how fast it goes;
- keep one rigid body for the car and let each wheel be a ray: no mass, no
  spin, a point of contact with a spring and friction;
- give the rays' wheels their spin back, and a tyre model and a drivetrain.

## The algorithms

All three drive the same car (a 1240 kg body, 40 kg wheels, springs that
sag 10 cm, rear drive of 2600 N m and 120 kW at the wheels; [`shared/car.ts`](shared/car.ts))
on the same ground ([`shared/terrain.ts`](shared/terrain.ts): a 491 m stadium
circuit, the ground rolling ±0.8 m, a 10 m ramp to 1.1 m and a drop on the
north straight, the east end banked 20°, a 12 cm kerb across the south
straight; well beyond the circuit the hills fade to a flat plain that goes
on for ever). The scripted driver ([`shared/car.ts`](shared/car.ts)) follows the
centre line by pure pursuit at 80 km/h on the straights and 0.55 g through
the ends until W A S D take over.

| Algorithm | What it keeps | Lap (scripted) | Off the line | The jump | Cost |
|-----------|---------------|----------------|--------------|----------|------|
| [Arcade](arcade/README.md) | Position, heading, speed | 29.2 s | 0.5 m | none: glued | 3 ms a simulated second |
| [Raycast Vehicle](raycast/README.md) | One rigid body, four rays | 28.9 s | 0.9 m | 0.41 s in the air | 20 ms |
| [Raycast with Tyre Model](raycast-tyres/README.md) | The same, wheels that spin on tyres | 29.4 s | 0.6 m | 0.41 s | 15 ms |

(Measured in Node at 1 ms steps; the cost is the time to simulate one
second of driving, measured before the hull below, which adds about a
tenth. The tests check the laps, the rest height, the slopes, the jump,
the kerb, that every car turns the way it is steered, and that a rolled
car stays on top of the ground.)

The two raycast cars' bodies also meet the ground themselves
([`shared/hull.ts`](shared/hull.ts)): sixteen points of the shell the view
draws, held out of the ground by impulses with friction and pushed back
out by moving the body. Their wheels are rays cast down the body's own
axis, so they hold it up only while it is the right way up; without the
hull a car that rolled onto its side or roof fell through the ground and
kept falling. Upright, the sills ride 0.30 m up, and on the scripted lap
the body touches only twice, a few milliseconds each: the bumper at the
foot of the ramp and on the nose-down landing, which costs the lap 0.1 s.

The plan also had a fourth: rigid-body wheels on XPBD joints, five bodies
with the wheels touching the ground themselves. It drives straight and
turns gently, but it could not be made to drive the circuit stably (its
friction and its contacts fought the joints); [`xpbd-attempt/`](xpbd-attempt/README.md)
keeps the last version and what was tried. It is not in the library.

## What to look for

- **The jump** (start "The ramp"): the arcade car stays on the ground and
  drops down the far side of the ramp in a frame; the raycast cars leave
  it at 80 km/h and fly 0.41 s, their wheels hanging at full travel.
- **The kerb** (start "The kerb"): with one ray a wheel jumps the kerb's
  12 cm in a single step (the ray finds nothing until the wheel's centre
  is over it); with a fan of rays the wheel's front meets the edge first
  and it rises over several steps (no step more than 4.9 cm).
- **The banked end**: the raycast cars lean into the bank; the arcade car
  tilts with the ground under its four wheels.
- **Drive it** (W A S D): the arcade car cannot spin whatever you do; the
  raycast car slides when its friction circles are full; the tyre model's
  car spins its rear wheels off the line, locks them under the brakes and
  slides its tail on the handbrake (Space).
- **Roll it** (cut across the inside of the banked end, or slide off its
  outside, where the bank meets the ground beyond in a 2 m embankment): a
  raycast car can roll over and comes to rest on its roof or side, the
  panel saying so (R puts it back at the start); the arcade car only tilts
  with the ground.

## Further reading

- Marco Monster, "Car Physics for Games" (2003), the tutorial many game
  cars started from.
- Brian Beckman, "The Physics of Racing" (1991–2001), on tyres and weight
  transfer for game developers.
- Erin Catto, "Iterative Dynamics with Temporal Coherence", Game
  Developers Conference (2005), on sequential impulses.
- Matthias Müller, Miles Macklin, Nuttapong Chentanez, Stefan Jeschke and
  Tae-Yong Kim, "Detailed Rigid Body Simulation with Extended Position
  Based Dynamics", Computer Graphics Forum 39 (2020), the method of the
  unfinished fourth.
