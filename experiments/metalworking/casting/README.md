# Casting

Molten metal in a sand mould, cut through the middle, freezing from the
walls inwards.

## The idea

Metal gives off as much heat in freezing as in cooling by several hundred
degrees, and stays at the same temperature while it does. The mould has to
carry that heat away, and sand is slow. A rule of Nikolai Chvorinov's (1940)
follows: freezing time goes as the **square of volume over surface**. Thick
places freeze last.

It also shrinks as it freezes: steel by 4%, aluminium by 6.6%. While there is
liquid about, it runs in to make up. A thick place cut off by thin ones that
froze before it has nowhere to draw from, and ends with a hole.

So foundries add metal that is not wanted: a **feeder**, thicker than the part
and higher, which freezes after it and is sawn off. Or they set a block of
iron, a **chill**, in the sand, to make a thick place freeze sooner.

## How it works

[`mould.ts`](mould.ts), 144 × 84 squares of 2.5 mm:

- **Heat** (`run`) flows between neighbours, faster through metal and iron than
  through sand. What each square keeps count of is its heat content, not its
  temperature (the **enthalpy method**): the temperature is read off it, and
  the freezing front needs no looking after.
- **Shrinkage** (`feed`): once a frame the pools of liquid are found by flood
  fill. What has shrunk out of a pool's edge is taken from its highest
  squares, which empty.

[`parts.ts`](parts.ts) draws the parts, their feeders and chills.

## Parameters and controls

| | |
|---|---|
| Part | Four, or your own |
| Metal | Steel freezes quicker than aluminium in sand: being hotter, it drives the heat out |
| Feeder, Chill | The two cures |
| Colour | Heat (stretched to the metal's own melting point), or when each place froze |
| Pencil | Draw more metal, feeder, sand or chill; it is poured again when you let go |

## What to look for

Steel; the hole as a share of the part, and how much of the pour is the part:

| Part | Alone | With its feeder | Of the metal poured |
|---|---:|---:|---:|
| Plate with a boss | 2.9% | none | 54% |
| Bracket | 2.9% | none | 53% |
| Stepped bar | 2.9% | none | 55% |
| Wheel | 3.0% | 0.1% | 55% |

- **Four times as long.** A 15 mm steel plate freezes in 94 s, one of 30 mm in
  364 s: Chvorinov's square.
- **The bands** (when it froze) close in on the ringed spot. If the ring is in
  the part, so is the hole.
- **A chill alone is no cure.** It moves the hole. With a feeder it helps the
  metal freeze towards the feeder, and the casting is out sooner.
- **Draw a feeder lower than the part** and it does nothing: the part feeds
  *it*.

## Limits

- The mould is full and still at the start; pouring and currents in the
  liquid are left out.
- Liquid only ever falls to feed a pool; pressure cannot push it uphill, and
  a sagging skin over a hole stays up.
- The section goes endlessly into the page, so times are longer than for a
  compact part.

## References

- Nikolai Chvorinov, "Theorie der Erstarrung von Gussstücken", Die Giesserei
  27 (1940).
- Vaughan Voller and C. Prakash, "A fixed grid numerical modelling
  methodology for convection-diffusion mushy region phase-change problems",
  International Journal of Heat and Mass Transfer 30 (1987).
- John Campbell, *Complete Casting Handbook* (2nd ed., 2015).
