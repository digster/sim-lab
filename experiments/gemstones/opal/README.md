# Opal

Play of colour: patches of pure, shifting colour in a milky or dark stone,
made by diffraction rather than by any pigment.

## The idea

In 1964 Sanders, looking at precious opal under the electron microscope,
found it is made of silica spheres, all about the same size (150 to 350
nm), stacked in ordered layers. Spacing that regular, close to a
wavelength of light, makes each ordered region a **3D diffraction
grating**. Light reflected off stacked planes a distance `d` apart adds up
only at the wavelength where the round trip between planes is a whole
number of wavelengths: **Bragg's law**,

```
m λ = 2 n d cos θ
```

with `θ` the angle between the light and the planes' normal, `n ≈ 1.45` the
stone's mean index and `m` the order. And like a mirror, the planes send
that colour only one way: towards the eye when their normal is close to
the half vector of the light and eye directions.

A precious opal is a mosaic of such regions (domains), each with its own
sphere size and orientation. Each lights up in its own colour when it
happens to mirror a light into your eye, and as the stone moves the
patches flash and change: green and blue from small spheres, orange and
red only from the largest (red light, 650 nm, needs `d` of at least about
225 nm even head on, which is why red-flashing opal is the most prized).

## How it works

All in [`opal.frag`](opal.frag), with the dome in
[`../shared/dome.glsl`](../shared/dome.glsl):

1. Find the dome and refract the view into the stone (index 1.45); the
   surface also reflects the studio.
2. The domain just under the surface: the cell of a 3D jittered grid
   (Voronoi), at *Patches per unit*. Each domain gets, from hashes, a plane
   normal (leaning towards vertical, as opal layers often do), a sphere
   spacing between 190 and 330 nm and a brilliance (some domains are
   disordered and show nothing: "potch"). Smooth noise bends each domain's
   planes a little, so its colour rolls across it, and domains fade near
   their borders.
3. For each spotlight, refracted into the stone: a sharp lobe
   `|normal · h|^60` (h the half vector) times the Bragg colours of the
   first and second orders that fall in the visible range.
4. For the broad light tent: whichever way a domain's planes mirror the
   view, the tent is probably there, so every ordered domain glows a
   little in its own colour.
5. The body: milky white or dark, lit by the tent.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Body colour | White opal (milky) or black opal (dark body, vivid colours) |
| Patches per unit | Domain size: harlequin (large) to pinfire (tiny) |
| Play of colour | Strength of the diffraction |
| Turntable | How fast it turns |
| Show | The stone, or the play of colour alone |

## What to look for

- **Flashes.** Spotlight reflections in a domain flash bright and coloured
  as the stone turns, then go dark.
- **Colour follows angle.** Stop the turntable and orbit slowly: each
  patch shifts colour, because `cos θ` changes with the viewing angle
  (towards blue at steeper angles).
- **Black opal.** The dark body absorbs the scattered white light that
  washes out the colours of a white opal: the same diffraction, far more
  vivid.
- *Show: Play of colour only* separates the diffraction from the body and
  the surface reflection.

## Limits

- Domains are drawn at one depth under the surface, not as a volume.
- The Bragg reflection is modelled as a lobe and a single wavelength per
  order; real domains have a finite size, which broadens both.
- Refraction of the reflected colour on its way out is ignored.

## References

- J. V. Sanders, "Colour of Precious Opal", Nature 204 (1964).
- Kurt Nassau, *The Physics and Chemistry of Color* (2nd ed., 2001),
  chapter on diffraction.
- Pete Vukusic and J. Roy Sambles, "Photonic structures in biology",
  Nature (2003): the same physics in butterflies and beetles.
