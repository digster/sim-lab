# Ant Colonies

A colony finds the short way to food, keeps its brood fed and its nest clean,
and mends its ways when something changes. No ant knows any of this.

## The problem

An ant sees little, remembers little and lives for some weeks. A colony of them
solves problems that would puzzle its brightest member, and there is no member
that is told, or tells the others, what to do. The queen lays eggs; she gives no
orders.

What there is instead is **marks left where others will find them**: scent on the
ground, rubbish in a heap, brood that smells hungry. One ant changes the place,
and the changed place changes what the next one does. The biologist Pierre-Paul
Grassé called this *stigmergy*. Two things make it work: what is good gets marked
again by those it draws (**positive feedback**), and marks fade (**forgetting**).

## The algorithms

| Algorithm | What the colony does | Marks | Forgetting |
|-----------|----------------------|-------|------------|
| [Foraging Trails](trails/README.md) | Finds food and brings it home past walls | Two scents on the ground | They evaporate |
| [The Double Bridge](double-bridge/README.md) | Picks the shorter of two ways | Scent at two forks | Hardly any, and that is its weakness |
| [Division of Labour](labour/README.md) | Shares out three jobs | How loud each job cries | Quiet follows work |
| [Ant Colony Optimisation](colony-optimisation/README.md) | Finds a short trip through many towns | Numbers on every way | A few per cent a round |

## What to look for

- **Take something away.** Wipe out a trail, open the bridge late, remove all the
  nurses, move a town. Which colonies recover, and which are stuck with what they
  once decided?
- **Too good a memory is as bad as none.** On the bridge, marks that never fade
  keep a colony on the long way for ever; marks that fade in seconds never let it
  choose at all.
- **Chance has a say.** The same colony run again may settle on something else.

## Further reading

- Bert Hölldobler and Edward O. Wilson, *The Ants* (1990).
- Eric Bonabeau, Marco Dorigo and Guy Theraulaz, *Swarm Intelligence: From Natural
  to Artificial Systems* (1999).
- Deborah Gordon, *Ant Encounters: Interaction Networks and Colony Behavior*
  (2010).
