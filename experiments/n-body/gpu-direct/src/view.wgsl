// Drawing the stars: each a small Gaussian splat facing the camera, added
// up as light into a half-float buffer (so a dense core can hold far more
// than 1), then tone mapped into the frame with 1 − e^(−light), the same
// curve as the other algorithms' views.

struct Frame {
    view_proj: mat4x4<f32>,
    // Width and height in pixels, a star's half-width in pixels, the light
    // one star adds.
    screen: vec4<f32>,
}

@group(0) @binding(0) var<uniform> frame: Frame;

struct StarOut {
    @builtin(position) clip: vec4<f32>,
    @location(0) corner: vec2<f32>,
    @location(1) colour: vec3<f32>,
}

@vertex
fn vs_star(
    @builtin(vertex_index) vertex: u32,
    // The body's position (xyz, mass) and velocity (xyz, galaxy), read
    // straight from the simulation's buffer as instance data.
    @location(0) position: vec4<f32>,
    @location(1) velocity: vec4<f32>,
) -> StarOut {
    var corners = array<vec2<f32>, 6>(
        vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0, 1.0),
        vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, 1.0), vec2<f32>(-1.0, 1.0),
    );
    let corner = corners[vertex];
    // The two central masses: bigger and brighter.
    let core = position.w > 0.1;
    let size = select(frame.screen.z, frame.screen.z * 2.5, core);
    var out: StarOut;
    let clip = frame.view_proj * vec4<f32>(position.xyz, 1.0);
    if clip.w <= 0.0 {
        // Behind the camera: off the screen.
        out.clip = vec4<f32>(2.0, 2.0, 2.0, 1.0);
    } else {
        out.clip = clip + vec4<f32>(corner * size / frame.screen.xy * 2.0 * clip.w, 0.0, 0.0);
    }
    out.corner = corner;
    let warm = vec3<f32>(1.0, 0.7, 0.4);
    let cool = vec3<f32>(0.45, 0.7, 1.0);
    out.colour = select(warm, cool, velocity.w > 0.5) * frame.screen.w * select(1.0, 8.0, core);
    return out;
}

@fragment
fn fs_star(in: StarOut) -> @location(0) vec4<f32> {
    // A Gaussian, down to 2% at the square's edge.
    let glow = exp(-4.0 * dot(in.corner, in.corner));
    return vec4<f32>(in.colour * glow, 0.0);
}

@group(0) @binding(0) var light: texture_2d<f32>;

@vertex
fn vs_full(@builtin(vertex_index) vertex: u32) -> @builtin(position) vec4<f32> {
    // One triangle covering the screen.
    let uv = vec2<f32>(f32((vertex << 1u) & 2u), f32(vertex & 2u));
    return vec4<f32>(uv * 2.0 - 1.0, 0.0, 1.0);
}

@fragment
fn fs_tone(@builtin(position) pixel: vec4<f32>) -> @location(0) vec4<f32> {
    let l = textureLoad(light, vec2<i32>(pixel.xy), 0).rgb;
    return vec4<f32>(1.0 - exp(-l), 1.0);
}
