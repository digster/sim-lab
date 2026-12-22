# Forces at Rest

At every moment the bridge is in balance. Work out the balance, and every
member's force falls out.

## The idea

Treat every member as a very stiff spring. Put the lorry somewhere, and the
joints sink a little until the springs' pulls balance the weights at every
joint. That is one linear equation for each way a joint can move, `K u = f`:
`K` says how stiff the bridge is, `f` is the load, `u` how far the joints go.
This is the **direct stiffness method**, the ancestor of finite elements and
still what bridge software does.

## How it works

`solve` in [`../shared/bridge.ts`](../shared/bridge.ts):

1. Each member adds `E A / L` between its two joints, along its direction.
2. Loads: half of each member's weight at its ends, the road's 3 kN a metre,
   and each axle shared between the two joints of the deck either side of
   it.
3. Eliminate. If a pivot vanishes, nothing resists some movement: the bridge
   is a **mechanism**.
4. A member's force is its stiffness times how much its ends have moved
   apart. A cable that came out pushed is left out, and the sum done again.

With *Joints: Welded* every joint can also turn, members bend, and a third
equation a joint appears.

[`main.ts`](main.ts) compares each force with what the member can take, and
removes the worst one if it is past it, one every third of a second so the
cascade can be followed. When no balance is left the pieces are handed to
the moving bridge's physics to fall.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Bridge | A design to start from |
| Members' steel | Cross-section of every member: strength in tension grows with it, buckling strength with its square |
| Joints | Pinned, as trusses are drawn, or welded stiff |
| Each vehicle heavier than the last | From a car to a tank on its transporter |
| Speed | How fast they creep; it does not change the forces |
| Sag drawn this many times over | The real sag is a few millimetres |

## What to look for

- **The chart** climbs as the load nears the middle: bending is greatest
  there. A bridge's worst moment is not the same for every member.
- **Pratt and Warren.** The Pratt's long diagonals are pulled and its short
  uprights pushed, which wastes less on buckling: 82% against 95% under the
  44 t lorry.
- **Double the steel**: tension members get twice as strong, slender struts
  four times.

## Limits

- Nothing moves, so nothing bounces, and a failure takes its load away
  gently. [Bridge in Motion](../dynamics/README.md) shows what that misses.
- Two dimensions: a real truss can also buckle sideways as a whole.

## References

- James Clerk Maxwell, "On the Calculation of the Equilibrium and Stiffness
  of Frames", Philosophical Magazine 27 (1864).
- Leonhard Euler's buckling load (1744); Stephen Timoshenko and James Gere,
  *Theory of Elastic Stability* (1961).
