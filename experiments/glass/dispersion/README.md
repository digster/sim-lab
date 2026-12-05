# Dispersion

Glass bends blue light more than red. Trace each colour of light on its own
path and white light splits into a spectrum, as in a prism or a diamond's
fire.

## The idea

A material's index of refraction depends on the wavelength `λ`: in glass it
falls from violet to red. **Cauchy's equation** captures this well across
the visible range:

```
n(λ) = A + B / λ²          (λ in micrometres)
```

This algorithm writes it around the index glass catalogues quote, `n_d`, at
the yellow helium d-line (587.6 nm), so that *Index of refraction* keeps its
usual meaning and *Dispersion* is `B`:

```
n(λ) = n_d + B · (1/λ² − 1/0.5876²)
```

How strongly a glass disperses is usually given by its **Abbe number**,
`V = (n_d − 1) / (n_F − n_C)`, from the blue (486.1 nm) and red (656.3 nm)
hydrogen lines. With Cauchy's equation `n_F − n_C = 1.910 B`, so the
presets come from real glasses: crown glass BK7 (`n_d` 1.517, V 64) has
`B ≈ 0.0042 µm²`, a dense flint (1.785, V 26) about 0.016, diamond (2.417,
V 55) about 0.0135. The default, 0.02, exaggerates so the effect is plain.

Light is then rendered **spectrally**: each sample picks one wavelength,
follows the path that wavelength takes (with its own `n`, so its own bends
and its own critical angle), and adds what it sees through that
wavelength's colour.

## How it works

[`sample.frag`](sample.frag) is a buffer pass (see the shader runtime's
[buffers](../../../docs/shader-runtime.md#buffers-shaders-that-keep-state)):
every step adds one sample per pixel to `accum`, and
[`../shared/display.frag`](../shared/display.frag) shows the average.

1. **Pick a wavelength** in 380–720 nm. Steps take the sixteen
   sixteenths of the range in turn, each jittered (stratified sampling), so
   every colour is covered within a few frames.
2. **Trace** the glass as [Ray-Traced Glass](../ray-traced/README.md) does,
   with that wavelength's index.
3. **Weight by the wavelength's colour**, `wavelengthColor`: the CIE 1931
   colour matching functions (Wyman, Sloan and Shirley's analytic fit),
   converted to linear sRGB, clipped at zero (pure spectral colours lie
   outside sRGB) and divided by their averages over the range (0.518,
   0.339, 0.321, measured numerically), so that an even mix of all
   wavelengths adds up to exactly white.
4. The scene is RGB, not spectral, so what a ray sees is filtered through
   the wavelength's colour: a common shortcut that keeps white light
   white and splits it correctly wherever the glass separates the paths.

Changing a parameter or moving the camera starts the average over.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Shape | The Prism shows it best; the default view looks through two of its faces |
| Index of refraction | `n_d`, at 587.6 nm |
| Dispersion | Cauchy's `B`; 0 is ray-traced glass |
| Tint, Tint density | As in the other algorithms |
| Internal bounces | As in Ray-Traced Glass |
| Wavelengths per frame | Samples per pixel per frame; 0 freezes the average |

## What to look for

- **Rainbow edges.** Through the prism, each check of the floor gets a
  blue fringe on one side and a red one on the other: the two ends of the
  spectrum land in slightly different places.
- **Blue bends more.** Compare the fringes' order with the direction the
  prism bends the picture: blue is always on the side of the stronger bend.
- **How little real glass disperses.** *Crown glass (as it is)*: the
  fringes almost vanish. Lenses made of such glass still show colour
  fringes (chromatic aberration), which is why good lenses pair a crown and
  a flint element.
- **Fire.** *Diamond* on the Prism: high index plus dispersion, and the
  light that bounces inside several times comes out split.
- **Convergence.** Freshly started, the picture is speckled with colour;
  it settles within a second or two at the default rate.

## Limits

- Cauchy's two-term equation; precise work uses Sellmeier's equation.
- RGB scene filtered by wavelength, not a spectral scene: a pure red light
  seen through the prism stays red, but its tiny spread is approximate.
- No caustics: the floor shows no rainbow cast by the prism.
- Like the other algorithms, perfectly smooth surfaces.

## References

- Matt Pharr, Wenzel Jakob and Greg Humphreys, [*Physically Based Rendering*](https://pbr-book.org/) (4th ed.), sections 4.6 (spectral rendering) and 9.3.
- Chris Wyman, Peter-Pike Sloan and Peter Shirley, "Simple Analytic Approximations to the CIE XYZ Color Matching Functions", JCGT (2013).
- Eugene Hecht, *Optics* (5th ed.), section 3.5.1, "Dispersion".
- SCHOTT optical glass data sheets (N-BK7: `n_d` 1.5168, `V_d` 64.17).
