// Grains drawn as spheres: each is a camera-facing square (two triangles)
// whose fragments trace the exact sphere and write its true depth, so
// thousands of perfect spheres cost two triangles each. A shadow map from
// the sun (an orthographic view, drawn the same way) shades grains and
// floor. Colours are written display-ready (gamma-encoded), as Sim Lab's
// surfaces expect.

struct Frame {
    view_proj: mat4x4<f32>,
    light_proj: mat4x4<f32>,
    // xyz: the eye; w: the floor's height.
    camera: vec4<f32>,
    camera_right: vec4<f32>,
    camera_up: vec4<f32>,
    // xyz: towards the sun; w: the floor's half-width.
    sun: vec4<f32>,
    light_right: vec4<f32>,
    light_up: vec4<f32>,
    // xy: output size in pixels.
    resolution: vec4<f32>,
    inverse_view_proj: mat4x4<f32>,
    // x, half-width (z), height, and 1 if there is a wall.
    wall: vec4<f32>,
};

@group(0) @binding(0) var<uniform> frame: Frame;
@group(1) @binding(0) var shadow_map: texture_depth_2d;
@group(1) @binding(1) var shadow_sampler: sampler_comparison;

struct Grain {
    @location(0) centre_radius: vec4<f32>,
    // rgb: albedo (linear); a: how open the grain is to the sky (1: fully).
    @location(1) colour: vec4<f32>,
};

struct SphereOut {
    @builtin(position) clip: vec4<f32>,
    @location(0) world: vec3<f32>,
    @location(1) centre_radius: vec4<f32>,
    @location(2) colour: vec4<f32>,
};

const CORNERS = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(-1.0, 1.0),
    vec2<f32>(-1.0, 1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0, 1.0));

// A little larger than the sphere: under perspective its outline is wider
// than its radius at the centre's depth.
const MARGIN: f32 = 1.3;

@vertex
fn vs_sphere(@builtin(vertex_index) v: u32, grain: Grain) -> SphereOut {
    let c = CORNERS[v];
    let r = grain.centre_radius.w;
    let world = grain.centre_radius.xyz + (frame.camera_right.xyz * c.x + frame.camera_up.xyz * c.y) * r * MARGIN;
    var out: SphereOut;
    out.clip = frame.view_proj * vec4<f32>(world, 1.0);
    out.world = world;
    out.centre_radius = grain.centre_radius;
    out.colour = grain.colour;
    return out;
}

struct SphereFragment {
    @location(0) colour: vec4<f32>,
    @builtin(frag_depth) depth: f32,
};

fn sky(d: vec3<f32>) -> vec3<f32> {
    let up = clamp(d.y, -1.0, 1.0);
    let above = mix(vec3<f32>(0.46, 0.52, 0.6), vec3<f32>(0.14, 0.26, 0.5), pow(max(up, 0.0), 0.6));
    return select(above, vec3<f32>(0.32, 0.3, 0.29), up < 0.0);
}

// Fraction of sunlight reaching `p` (3×3 percentage-closer filtering).
fn sunlight(p: vec3<f32>, n: vec3<f32>) -> f32 {
    let lp = frame.light_proj * vec4<f32>(p + n * 0.004, 1.0);
    let uv = vec2<f32>(lp.x * 0.5 + 0.5, 0.5 - lp.y * 0.5);
    if (any(uv < vec2<f32>(0.0)) || any(uv > vec2<f32>(1.0))) {
        return 1.0;
    }
    let texel = 1.0 / vec2<f32>(textureDimensions(shadow_map));
    var lit = 0.0;
    for (var y = -1; y <= 1; y++) {
        for (var x = -1; x <= 1; x++) {
            lit += textureSampleCompareLevel(shadow_map, shadow_sampler, uv + vec2<f32>(f32(x), f32(y)) * texel, lp.z - 0.0015);
        }
    }
    return lit / 9.0;
}

fn light(albedo: vec3<f32>, p: vec3<f32>, n: vec3<f32>, open: f32) -> vec3<f32> {
    let sun = frame.sun.xyz;
    let direct = vec3<f32>(1.5, 1.4, 1.25) * max(dot(n, sun), 0.0) * sunlight(p, n);
    let ambient = vec3<f32>(0.2, 0.24, 0.32) * (0.55 + 0.45 * n.y) * open;
    return albedo * (direct + ambient);
}

// The shaders' tone curve (ACES fit) and display gamma.
fn finish(c: vec3<f32>) -> vec4<f32> {
    let t = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), vec3<f32>(0.0), vec3<f32>(1.0));
    return vec4<f32>(pow(t, vec3<f32>(1.0 / 2.2)), 1.0);
}

@fragment
fn fs_sphere(in: SphereOut) -> SphereFragment {
    let eye = frame.camera.xyz;
    let centre = in.centre_radius.xyz;
    let r = in.centre_radius.w;
    let d = normalize(in.world - eye);
    let oc = eye - centre;
    let b = dot(oc, d);
    let h = b * b - (dot(oc, oc) - r * r);
    if (h < 0.0) {
        discard;
    }
    let p = eye + d * (-b - sqrt(h));
    let n = (p - centre) / r;
    let clip = frame.view_proj * vec4<f32>(p, 1.0);
    var out: SphereFragment;
    out.colour = finish(light(in.colour.rgb, p, n, in.colour.a));
    out.depth = clip.z / clip.w;
    return out;
}

// The shadow map: the same squares, facing the sun, traced along the sun's
// direction.
@vertex
fn vs_shadow(@builtin(vertex_index) v: u32, grain: Grain) -> SphereOut {
    let c = CORNERS[v];
    let r = grain.centre_radius.w;
    let world = grain.centre_radius.xyz + (frame.light_right.xyz * c.x + frame.light_up.xyz * c.y) * r;
    var out: SphereOut;
    out.clip = frame.light_proj * vec4<f32>(world, 1.0);
    out.world = world;
    out.centre_radius = grain.centre_radius;
    out.colour = grain.colour;
    return out;
}

@fragment
fn fs_shadow(in: SphereOut) -> @builtin(frag_depth) f32 {
    let r = in.centre_radius.w;
    let off = in.world - in.centre_radius.xyz;
    let rho2 = dot(off, off);
    if (rho2 > r * r) {
        discard;
    }
    let p = in.world + frame.sun.xyz * sqrt(r * r - rho2);
    let clip = frame.light_proj * vec4<f32>(p, 1.0);
    return clip.z / clip.w;
}

// Sky, floor and wall, one full-screen triangle: each pixel's ray meets
// the wall (if there is one: a slab facing +x), the floor (a square of
// half-width frame.sun.w at height frame.camera.w), or the sky.
struct Fullscreen {
    @builtin(position) clip: vec4<f32>,
    @location(0) ndc: vec2<f32>,
};

@vertex
fn vs_backdrop(@builtin(vertex_index) v: u32) -> Fullscreen {
    let p = vec2<f32>(f32((v << 1u) & 2u), f32(v & 2u)) * 2.0 - 1.0;
    var out: Fullscreen;
    out.clip = vec4<f32>(p, 1.0, 1.0);
    out.ndc = p;
    return out;
}

struct BackdropFragment {
    @location(0) colour: vec4<f32>,
    @builtin(frag_depth) depth: f32,
};

@fragment
fn fs_backdrop(in: Fullscreen) -> BackdropFragment {
    let far = frame.inverse_view_proj * vec4<f32>(in.ndc, 1.0, 1.0);
    let eye = frame.camera.xyz;
    let d = normalize(far.xyz / far.w - eye);
    var out: BackdropFragment;
    out.colour = finish(sky(d));
    out.depth = 1.0;
    let floor_y = frame.camera.w;
    let t = (floor_y - eye.y) / d.y;
    if (d.y < 0.0 && t > 0.0) {
        let p = eye + d * t;
        let half = frame.sun.w;
        let edge = max(abs(p.x), abs(p.z));
        // A light floor with a faint 10 cm grid, for scale.
        let cell = abs(fract(p.xz * 10.0 + 0.5) - 0.5);
        let line = 1.0 - 0.12 * smoothstep(0.03, 0.0, min(cell.x, cell.y));
        let albedo = vec3<f32>(0.34, 0.33, 0.31) * line;
        let lit = light(albedo, p, vec3<f32>(0.0, 1.0, 0.0), 1.0);
        let fade = smoothstep(half, half * 0.8, edge);
        out.colour = finish(mix(sky(d), lit, fade));
        let clip = frame.view_proj * vec4<f32>(p, 1.0);
        out.depth = clamp(clip.z / clip.w, 0.0, 1.0);
    }
    if (frame.wall.w > 0.5 && d.x < 0.0) {
        let tw = (frame.wall.x - eye.x) / d.x;
        let q = eye + d * tw;
        let hit = tw > 0.0 && abs(q.z) < frame.wall.y && q.y > floor_y && q.y < floor_y + frame.wall.z;
        if (hit && (d.y >= 0.0 || tw < t)) {
            // Pale plaster, facing +x.
            let lit = light(vec3<f32>(0.5, 0.49, 0.47), q, vec3<f32>(1.0, 0.0, 0.0), 1.0);
            out.colour = finish(lit);
            let clip = frame.view_proj * vec4<f32>(q, 1.0);
            out.depth = clamp(clip.z / clip.w, 0.0, 1.0);
        }
    }
    return out;
}
