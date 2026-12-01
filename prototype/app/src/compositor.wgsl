// Compositor shaders.
//   fs_water: the app's own animated shader (cool blue sum-of-sines water),
//             with a ripple at the pointer.
//   fs_blit:  shows the shared IOSurface the renderer process draws into.
// Both use one full-screen triangle.

struct VsOut {
    @builtin(position) position: vec4<f32>,
    @location(0) uv: vec2<f32>,   // 0..1, top-left origin
};

@vertex
fn vs_fullscreen(@builtin(vertex_index) i: u32) -> VsOut {
    let uv = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u));
    var out: VsOut;
    out.position = vec4<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0, 1.0);
    out.uv = uv;
    return out;
}

// ---------------------------------------------------------------- water --

struct Water {
    resolution: vec2<f32>,
    pointer: vec2<f32>,   // drawable pixels, top-left origin; negative = none
    time: f32,
    pressed: f32,
    _pad: vec2<f32>,
};

@group(0) @binding(0) var<uniform> w: Water;

// Height of the water surface: a handful of directional sine waves.
fn height(p: vec2<f32>, t: f32) -> f32 {
    var h = 0.0;
    var dir = vec2<f32>(1.0, 0.3);
    var freq = 3.0;
    var amp = 0.5;
    for (var k = 0; k < 6; k++) {
        let d = normalize(dir);
        h += amp * sin(dot(d, p) * freq + t * (1.2 + 0.35 * f32(k)));
        // Rotate and sharpen each octave.
        dir = vec2<f32>(dir.x * 0.8 - dir.y * 0.6, dir.x * 0.6 + dir.y * 0.8);
        freq *= 1.55;
        amp *= 0.55;
    }
    return h;
}

@fragment
fn fs_water(@builtin(position) frag: vec4<f32>) -> @location(0) vec4<f32> {
    let res = w.resolution;
    let p = frag.xy / res.y * 2.0;
    let t = w.time;

    // Pointer ripple: rings spreading from the pointer, stronger when pressed.
    var ripple = 0.0;
    if (w.pointer.x >= 0.0) {
        let d = distance(frag.xy, w.pointer) / res.y;
        ripple = (0.25 + 0.5 * w.pressed) * sin(d * 60.0 - t * 8.0) * exp(-d * 6.0);
    }

    // Normal from finite differences, then simple sky-reflection shading.
    let e = 0.004;
    let h = height(p, t) + ripple;
    let hx = height(p + vec2<f32>(e, 0.0), t) + ripple;
    let hy = height(p + vec2<f32>(0.0, e), t) + ripple;
    // 0.3 scales slope to a normal that reads as waves at pane size.
    let n = normalize(vec3<f32>((h - hx) / e * 0.3, (h - hy) / e * 0.3, 1.0));
    let light = normalize(vec3<f32>(0.4, -0.5, 0.75));
    let diffuse = clamp(dot(n, light), 0.0, 1.0);
    let spec = pow(clamp(dot(reflect(-light, n), vec3<f32>(0.0, 0.0, 1.0)), 0.0, 1.0), 60.0);

    let deep = vec3<f32>(0.01, 0.07, 0.16);
    let shallow = vec3<f32>(0.05, 0.36, 0.52);
    var col = mix(deep, shallow, diffuse) + vec3<f32>(0.9, 0.95, 1.0) * spec;

    // Pointer dot so input is visible even on a still frame.
    if (w.pointer.x >= 0.0 && distance(frag.xy, w.pointer) < 5.0) {
        col = vec3<f32>(1.0);
    }

    // 2px cyan frame at the drawable edge, for checking alignment by eye.
    let edge = min(min(frag.x, frag.y), min(res.x - frag.x, res.y - frag.y));
    if (edge < 2.0) {
        col = vec3<f32>(0.0, 1.0, 1.0);
    }
    return vec4<f32>(col, 1.0);
}

// ----------------------------------------------------------------- blit --

@group(0) @binding(0) var shared_tex: texture_2d<f32>;
@group(0) @binding(1) var shared_sampler: sampler;

@fragment
fn fs_blit(in: VsOut) -> @location(0) vec4<f32> {
    return vec4<f32>(textureSample(shared_tex, shared_sampler, in.uv).rgb, 1.0);
}
