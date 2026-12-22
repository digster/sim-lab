# Diffraction Grating

Why a compact disc throws rainbows.

## The idea

The track of a CD is a spiral of 20,000 turns, 1.6 micrometres from one to the next. Look at any small piece, and it is a row of
parallel grooves. Each groove sends light in every direction. Whether the light of two neighbours adds up depends on how much
further one has come than the other, and that depends on the direction:

```
d · (sin in + sin out) = m · wavelength
```

*d* is the distance from groove to groove, *m* any whole number, the **order**. For one direction only one wavelength fits (in each
order). So white light is sorted by colour into a fan, and as every piece of the disc sees you under another angle, you see every
colour somewhere.

| Light falling straight on | Blue (450 nm) leaves at | Red (650 nm) leaves at |
|---|---:|---:|
| CD, 1,600 nm | 16° | 24° |
| DVD, 740 nm | 37° | 61° |
| Blu-ray, 320 nm | nowhere | nowhere |

## How it works

- `grating` in [`gratings.glsl`](../shared/gratings.glsl) takes the way in and the way out, works out how far they lean across the
  grooves together, and divides by 1, 2, 3 … to find the wavelength that fits each order.
- **Along** the grooves there are no steps, so there the disc is a plain mirror. A lamp is seen only where the disc mirrors it in that
  direction. That is why the colours lie in narrow rays that point to the middle, one for every lamp.
- For the window it goes the other way about ([`disc.frag`](disc.frag), `spreadRoom`): for twenty wavelengths and six orders, where must
  light have come from to go to you now? Was the window there?

## Parameters

| Parameter | Effect |
|-----------|--------|
| Disc, Groove to groove | |
| Lamps of | Daylight; a fluorescent tube; a sodium street light; a laser |
| Lamps | One to five |
| Wear | Scratches: rays get wide and dull |

## What to look for

- **Change the disc.** On a DVD the rainbow is spread wider and there are fewer orders. On a Blu-ray there is hardly any: its grooves are
  closer than a wavelength, so only light that both comes and goes at a slant can fit, and only up to green.
- **A fluorescent tube** gives a few bright stripes, not a rainbow. Its light *is* only a few colours. This is a spectrometer: hold a real
  disc under your own lamps.
- **Sodium light** leaves yellow alone. Everything is yellow or black.
- **Coarse grooves** (5,000 nm): the orders overlap, and the colours go pale.

## Limits

- How much light goes into each order is a guess; for real grooves it depends on their depth and shape.
- Pits are treated as grooves. They also scatter a little haze.

## References

- Jos Stam, "Diffraction Shaders", SIGGRAPH (1999), whose example was a CD.
- Christiaan Huygens' idea of every point as a source, in Born and Wolf, *Principles of Optics*, chapter 8.6.
