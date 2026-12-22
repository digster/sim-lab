# Genetic Algorithm

Try a crowd, copy the best with small mistakes, repeat.

## The idea

Breeding, without understanding. A creature's description is its **genome**:
where its joints are, which links are muscles, how far and when each one
swings. Every generation all of them are tried. Better ones get more
children, children differ slightly from their parents, and what works
spreads. John Holland set it out as an algorithm in the 1970s; Karl Sims bred
whole bodies with it in 1994.

## How it works

In [`evolver.ts`](evolver.ts), each generation:

1. **Try** every creature ([`trial`](../shared/body.ts)).
2. **Keep** the best 5% unchanged, so the best is never lost.
3. **Add** 4% new random ones, so the crowd never becomes a single family.
4. **Breed** the rest: draw four at random, let the best of them have a child
   (a **tournament**: it only asks who is better, not by how much, so one
   freak score cannot take over).

A child's mistakes ([`mutate`](../shared/genes.ts)) are mostly small shifts
of a swing, a phase, a joint or the beat. Now and then a bone turns into a
muscle, a new joint grows on a link, or a loose one drops off.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Task | Walk, jump, swim or climb |
| Creatures in a generation | A big crowd explores more and moves on more slowly |
| Size of the mistakes | 0.2 polishes; 3 is chaos |
| Seed | Another history |
| Time spent evolving | Milliseconds a frame: more is faster evolution, and may slow the picture |

## What to look for

- **Stairs in the chart.** Long flat stretches, then a jump: a new body plan
  arrives, and is polished.
- **Families.** The picture of the last generation soon shows near copies of
  one design. *Timid mutations* gets stuck in whatever family wins first.
- **The middle one** stays far below the best: most mistakes are harmful.

## Limits

- One family usually takes over, and a design that starts badly never gets
  the time to become good ([MAP-Elites](../map-elites/README.md) is the
  answer to that).
- No crossover: mixing two bodies with different joints rarely makes sense.

## References

- John Holland, *Adaptation in Natural and Artificial Systems* (1975).
- Karl Sims, "Evolving Virtual Creatures", SIGGRAPH (1994).
- Agoston Eiben and James Smith, *Introduction to Evolutionary Computing*
  (2nd ed., 2015).
