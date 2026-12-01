# FFT Ocean

Jerry Tessendorf's statistical ocean, computed on the CPU with NumPy and sent
to Sim Lab as frames. Instead of a handful of chosen waves, the sea is made
of 65,536 waves whose sizes follow a wind-driven spectrum, all summed at once
with inverse Fast Fourier Transforms.

## The idea

Oceanographers describe a sea by its *spectrum*: how much energy there is in
waves of each length and direction for a given wind. Tessendorf's method
turns that into a surface:

1. Fill a grid of wave vectors `k` with random amplitudes whose size follows
   the spectrum (here the Phillips spectrum): `h0(k)`.
2. Let each wave advance with its own deep-water frequency `ω = √(g·|k|)`:
   `h(k, t) = h0(k)·e^{iωt} + conj(h0(−k))·e^{−iωt}` (the second term keeps
   the result real).
3. An inverse FFT of `h(k, t)` gives the height at every grid point at time
   `t`. Multiplying by `i·k` first gives the slopes; other factors give the
   horizontal "choppy" displacement and its derivatives.

Because the grid is periodic, the patch tiles seamlessly.

## How it works

Everything is in [`main.py`](main.py).

- `initial_spectrum`: the Phillips spectrum for a wind speed and direction,
  with very short waves damped (they would only sparkle) and little energy
  against the wind, scaled so the significant wave height matches the
  Pierson-Moskowitz sea state for that wind. The random numbers are fixed, so
  changing the wind reshapes the same sea instead of reshuffling it.
- `fields`: one batched inverse FFT of six spectra gives height, both
  slopes, and the three derivatives of the choppy displacement.
- `shade`: seen from above at a slant. Fresnel sky reflection, a sun glint
  on steep facets, light scattered in the crests, and **foam where the
  Jacobian of the choppy displacement drops below ~0.45**, which is where the
  surface is about to fold over (a breaking crest).
- `main`: about 30 frames a second, upsampled 2× and tiled to the frame size,
  written with `simlab.connect().frames(...)`. A drag sets the wind direction.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Wind speed (m/s) | Sea state: longer, higher waves and more foam as it rises |
| Choppiness | Strength of the horizontal displacement: sharper crests and more foam |
| Sun height | Elevation of the sun in degrees: where the glints appear |

Drag in the output to set the wind direction.

## What to look for

- Wave crests line up with the wind; drag to turn it and watch the sea
  realign.
- Raise the wind from 5 to 20 m/s: the whole sea state changes consistently,
  because everything comes from one spectrum.
- Foam appears on crests that are about to break, not just on high points.

## Limits

- Seen only from above (no perspective or horizon in this version).
- One 256 × 256 patch over 250 m, tiled: from far enough away the repetition
  shows.
- CPU and NumPy: about 30 frames a second at this size; a GPU version
  (compute shaders) is how games run it.
- Needs uv (`uv sync` installs NumPy into the algorithm's own environment).

## References

- Jerry Tessendorf, "Simulating Ocean Water", SIGGRAPH course notes (2001).
- O. M. Phillips (1958) and W. J. Pierson & L. Moskowitz (1964) for the
  spectra.
- Fynn-Jorin Flügge, "Realtime GPGPU FFT Ocean Water Simulation" (2017), for a
  GPU implementation.
