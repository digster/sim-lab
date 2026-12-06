# Depth-First (Backtracker)

Walk from a random cell to a random neighbour not yet in the maze, carving
the wall between; when every neighbour is taken, back up the way you came
until one is free. Long, winding corridors and few dead ends.

## The idea

A depth-first search of the grid that visits neighbours in random order:
the tree it traces is the maze. Kept on an explicit stack (the "recursive
backtracker" is the same thing written with recursion):

1. Push a random starting cell.
2. Look at the cell on top of the stack. If it has neighbours not yet
   visited, pick one at random, carve the wall to it, mark it, push it.
3. Otherwise pop (back up), and repeat until the stack is empty.

It always runs as far as it can before turning back, so corridors are
long, branches are few, and the path between two cells tends to wander.

## How it works

[`main.ts`](main.ts): `generate`, about 20 lines; the current cell is
reported each step (drawn orange), so you can watch it back up. The maze, the measurements and the drawing are shared:
[`../shared/maze.ts`](../shared/maze.ts).

## Parameters

| Parameter | Effect |
|-----------|--------|
| Cells across | Width of the maze; the rows follow the pane's shape |
| Steps per frame | How many events a frame (5000: build at once) |
| Seed | Which maze (a click moves on to the next) |
| Show the solution | The path from the entrance to the exit |

## What to look for

- **Few dead ends**: 10.4% of cells, a third as many as any other
  generator here (averaged over 20 mazes of 40 × 25).
- **A long solution**: 27.2% of all cells on average, against 7% to 13%
  for the others. The path from the entrance to the exit winds through
  much of the maze.
- **Long single-colour stretches** when coloured by distance: one corridor
  carries you far from the entrance.
- **Biased**: on a 3 × 3 grid it can make only 88 of the 192 possible
  mazes (the test counts them).

## Limits

- The stack can grow to the whole maze (a long first corridor): memory
  in proportion to the cells.
- Easy to solve by wall-following despite the long path: there are few
  side branches to get lost in.

## References

- Jamis Buck, "Maze Generation: Recursive Backtracking" (2010) and
  *Mazes for Programmers* (2015).
- Robert Tarjan, "Depth-first search and linear graph algorithms", SIAM
  Journal on Computing 1 (1972).
