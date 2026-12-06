# Image Effects

Classic image filters, applied to three of the lab's own renders (Terrain
and Erosion's mountains, Sky and Atmosphere's clouds at golden hour, Black
Holes' disk), each with a before/after divider: press anywhere and the
divider jumps there.

## The problem

Filtering a picture means computing each output pixel from the input
pixels around it. The simplest filters (a blur, a sharpen) treat every
pixel alike and so blur edges along with everything else. The filters here
each do something more particular:

- keep edges while smoothing (**bilateral**, **Kuwahara**), which also
  gives painterly and cartoon looks;
- find edges (**Sobel**, **Difference of Gaussians**, **XDoG**), up to a
  pen-and-ink drawing;
- show a picture with very few levels without losing its tones
  (**dithering**, **halftone**, **error diffusion**), the problem of
  printers and early displays.

Most are **local** and **independent**: each output pixel depends only on
input pixels, so every pixel can be computed at once in a shader. Error
diffusion is not: each pixel needs the pixels before it to be finished, so
it is the one written in Python.

## The algorithms

All the shaders share [`shared/picture.glsl`](shared/picture.glsl) (the
pictures as `[[shader.textures]]`, fitted to cover the pane, and the
divider) and [`shared/divider.frag`](shared/divider.frag) (where the
divider is, in a 1×1 buffer). Sizes are in pixels of the 960×600 pictures.

| Algorithm | Per pixel | What it shows |
|-----------|-----------|---------------|
| [Bilateral Filter](bilateral/README.md) | A weighted average over a disk, weights by distance and by colour difference | Edge-preserving blur; a cartoon when strong |
| [Kuwahara Filter](kuwahara/README.md) | Means and variances of 4 squares or 8 soft sectors; keep the calmest | Painterly smoothing |
| [Edge Detection](edges/README.md) | A gradient, or the difference of two blurs | Outlines, and ink drawings (XDoG) |
| [Dithering](dithering/README.md) | Add a threshold pattern, then round | Bands against grain against cross-hatch |
| [Halftone](halftone/README.md) | A dot per screen cell, per ink | CMYK printing |
| [Error Diffusion](error-diffusion/README.md) | Round, pass the error on (Python) | Floyd-Steinberg and relatives |

## What to look for

- **Drag the divider** across an edge: bilateral and Kuwahara smooth the
  slopes of the mountains but not the ridge lines.
- **Dithering against error diffusion**, both at 2 levels: the Bayer
  pattern is a regular cross-hatch; Floyd-Steinberg's stipple is
  irregular and keeps finer detail.
- **The pictures** differ: the clouds are smooth gradients (where banding
  and dithering show most), the mountains have edges everywhere, the black
  hole is mostly dark.

## Further reading

- Rafael C. Gonzalez and Richard E. Woods, *Digital Image Processing* (4th
  ed., 2018).
- Carlo Tomasi and Roberto Manduchi, "Bilateral Filtering for Gray and
  Color Images", ICCV (1998).
- Jan Eric Kyprianidis, John Collomosse, Tinghuai Wang and Tobias Isenberg,
  "State of the 'Art': A Taxonomy of Artistic Stylization Techniques for
  Images and Video", IEEE Transactions on Visualization and Computer
  Graphics (2013).
- Robert Ulichney, *Digital Halftoning* (1987).
