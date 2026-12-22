# Metalworking

What a smith, a rolling mill, a hardening shop and a foundry do to metal, and
what the metal does back.

## The problem

Pull a piece of metal a little and it is a spring: let go and it is as it
was. Pull harder than its **yield stress** and it flows, and stays longer.
That one switch, from springing to flowing, is what lets metal be shaped at
all, and three things complicate it:

- **Heat.** Steel keeps its strength to 400 °C and has a fiftieth of it at
  1100 °C. Smiths work hot because it is fifty times easier.
- **Memory.** When some of a piece has flowed and some has only stretched,
  they no longer fit. Take the load off and they go on pushing at each other:
  **residual stress**, which can crack a part on a shelf or make it last
  twice as long.
- **Changing size.** Metal shrinks as it cools, shrinks more as it freezes,
  and steel swells when it hardens.

## The algorithms

| Algorithm | What is done | How it is worked out |
|-----------|--------------|----------------------|
| [Bending a Bar](bend/README.md) | Bent, let go, springs back | Layers across the thickness, Newton's method along the bar |
| [The Forge](forge/README.md) | Hammered, rolled, pressed in dies, extruded, cut | Material point method, a few thousand points |
| [Quenching](quench/README.md) | Red hot into water, oil or air | Rings: heat, structure and stress solved together |
| [Casting](casting/README.md) | Poured and left to freeze | Heat content on a grid, pools of liquid found each frame |

They share [`shared/metal.ts`](shared/metal.ts): how strength and stiffness
fall with temperature, and the colours of hot metal.

## What to look for

- **The same stress, two ways.** Bending and quenching both leave stress
  locked in, one because the outside was stretched further, the other
  because it cooled sooner.
- **Hot against cold** in the forge: 18 tonnes against 140 for the same blows.
- **Where things happen last matters most.** The last place to cool sets a
  quenched bar's stresses; the last to freeze is where a casting has its hole.

## Further reading

- Rodney Hill, *The Mathematical Theory of Plasticity* (1950).
- Serope Kalpakjian and Steven Schmid, *Manufacturing Engineering and
  Technology* (8th ed., 2020).
- J. E. Gordon, *The New Science of Strong Materials* (1968).
