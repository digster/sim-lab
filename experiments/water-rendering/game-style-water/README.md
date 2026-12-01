# Game-Style Water

Water as a game engine draws it: a separate Rust program with its own GPU
device, rendering an island, a sky and Gerstner-wave water into the surface
Sim Lab shares with it. The water refracts the scene below it, absorbs light
with depth and foams at the shore.

## The idea

In a game, water is not drawn on its own. The engine first draws everything
else, then draws the water on top while *reading* what is already there:

- the **depth buffer** says how far the ground is behind each water pixel, so
  the shader knows how much water the view ray crosses (the water's
  thickness);
- the **colour buffer** is what you would see without water, so the shader
  can show it through the surface, shifted by the wave normal (refraction).

Thickness drives the rest: thin water is clear and foamy (the shore), thick
water absorbs red first and turns blue-green.

## How it works

- [`src/main.rs`](src/main.rs): connects to Sim Lab (`simlab::Program`),
  wraps the two shared surfaces as wgpu render targets (`SharedTarget`), and
  runs at about 60 frames a second. Pointer drags and the wheel orbit and
  zoom its own camera, and so do the arrow keys or WASD while the output
  has focus; parameters and pause arrive from the app over stdin.
- [`src/scene.wgsl`](src/scene.wgsl), two passes:
  1. **Scene pass:** the sky (`fs_sky`), then the island terrain (a noisy
     mound from fractal noise, `terrain_height`) into a colour and a depth
     texture.
  2. **Output pass:** the scene colour is copied out (`fs_composite`), then
     the water mesh is drawn on top (`vs_water`, `fs_water`). Its vertices
     are displaced by 8 Gerstner waves that calm down over the shallows.
     `fs_water` reconstructs the ground position from the scene depth
     (`scene_point`), takes the distance to it as the thickness, samples the
     scene colour displaced by the normal (refraction, only for things that
     are actually under water), applies exponential absorption per colour
     channel, mixes in Fresnel sky reflection, and adds foam where the water
     is thin (the shore) and on sharp crests.

## Parameters

| Parameter | Effect |
|-----------|--------|
| Wave height | Amplitude of the longest wave |
| Choppiness | Gerstner steepness: rounded to pinched crests |
| Water clarity | How far light travels before being absorbed |
| Sun height | Elevation of the sun in degrees |

Drag (or hold the arrow keys or WASD) to orbit, scroll to zoom.

## What to look for

- The shoreline: clear, then turquoise, then deep blue as the water gets
  thicker, with foam where it is thinnest.
- Lower the clarity and the island's slopes vanish under murky water.
- The waves are calmer near the island than in open water.
- Compare it with [Gerstner Waves](../gerstner-waves/README.md): the same
  wave model, but here the water belongs to a scene.

## Limits

- Refraction is a screen-space trick: it can only show what is on screen,
  and is skipped where the displaced sample would be above the water.
- No reflections of the island itself, only of the sky.
- Building it needs the Rust toolchain (`cargo build --release`, about a
  minute the first time).

## References

- Mark Finch, "Effective Water Simulation from Physical Models", *GPU Gems*,
  chapter 1 (2004).
- Wojciech Toman, "Rendering Water as a Post-process Effect" (GameDev.net,
  2009), one write-up of the depth-based techniques used here (depth fade,
  screen-space refraction, shore foam).
