// p0-renderer's picture: warm metaballs orbiting a ring, with a crosshair at
// the pointer. Deliberately unlike the app's blue water shader, so a glance at
// the pane tells you which source is showing.

struct Uniforms {
    resolution: vec2<f32>,
    pointer: vec2<f32>,   // surface pixels, top-left origin; negative = none
    time: f32,
    pressed: f32,
    _pad: vec2<f32>,
};

@group(0) @binding(0) var<uniform> u: Uniforms;

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
    // One triangle covering the whole target.
    let uv = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u));
    return vec4<f32>(uv * 2.0 - 1.0, 0.0, 1.0);
}

@fragment
fn fs_main(@builtin(position) frag: vec4<f32>) -> @location(0) vec4<f32> {
    let res = u.resolution;
    let p = (frag.xy - 0.5 * res) / res.y;   // centred, aspect-correct
    let t = u.time;

    // Five blobs on a slowly turning ring.
    var field = 0.0;
    for (var k = 0; k < 5; k++) {
        let a = t * 0.7 + f32(k) * 1.2566;
        let r = 0.22 + 0.06 * sin(t * 1.3 + f32(k));
        let c = vec2<f32>(cos(a), sin(a)) * r;
        field += 0.012 / dot(p - c, p - c);
    }
    // The pointer adds its own blob, bigger while pressed.
    if (u.pointer.x >= 0.0) {
        let q = (u.pointer - 0.5 * res) / res.y;
        field += (0.006 + 0.012 * u.pressed) / dot(p - q, p - q);
    }

    let inside = smoothstep(0.9, 1.1, field);
    let glow = clamp(field * 0.25, 0.0, 1.0);
    var col = mix(vec3<f32>(0.06, 0.03, 0.08), vec3<f32>(1.0, 0.45, 0.1), glow);
    col = mix(col, vec3<f32>(1.0, 0.85, 0.5), inside);

    // Crosshair at the pointer, in pixels so it stays 1px sharp.
    if (u.pointer.x >= 0.0) {
        let d = abs(frag.xy - u.pointer);
        if ((d.x < 1.0 && d.y < 14.0) || (d.y < 1.0 && d.x < 14.0)) {
            col = vec3<f32>(1.0);
        }
    }

    // 2px magenta frame at the surface edge: lining it up against the web
    // UI's border is how alignment is checked by eye.
    let edge = min(min(frag.x, frag.y), min(res.x - frag.x, res.y - frag.y));
    if (edge < 2.0) {
        col = vec3<f32>(1.0, 0.0, 1.0);
    }
    return vec4<f32>(col, 1.0);
}
