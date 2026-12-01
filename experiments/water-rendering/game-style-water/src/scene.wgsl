// Game-Style Water: the shaders.
//
// Pass 1 (scene):  sky, then the island terrain -> scene colour + depth.
// Pass 2 (output): the scene colour copied to the output, then the water,
//                  which reads the scene depth (water thickness) and colour
//                  (refraction). This is how many game engines draw water.

struct Scene {
    view_proj: mat4x4<f32>,
    inv_view_proj: mat4x4<f32>,
    camera: vec4<f32>,      // xyz: position, w: time in seconds
    sun: vec4<f32>,         // xyz: direction towards the sun
    resolution: vec4<f32>,  // xy: target size in pixels
    params: vec4<f32>,      // x: wave height, y: choppiness, z: clarity
};

@group(0) @binding(0) var<uniform> scene: Scene;
@group(1) @binding(0) var scene_color: texture_2d<f32>;
@group(1) @binding(1) var scene_depth: texture_depth_2d;

const PI: f32 = 3.14159265;
const G: f32 = 9.81;

// ------------------------------------------------------------- shared --

fn hash(p: vec2<f32>) -> f32 {
    let q = fract(p * vec2<f32>(127.1, 311.7));
    return fract(sin(dot(q, vec2<f32>(12.9898, 78.233))) * 43758.5453);
}

fn noise(p: vec2<f32>) -> f32 {
    let i = floor(p);
    let f = fract(p);
    let u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2<f32>(1.0, 0.0)), u.x),
               mix(hash(i + vec2<f32>(0.0, 1.0)), hash(i + vec2<f32>(1.0, 1.0)), u.x), u.y);
}

fn fbm(p: vec2<f32>) -> f32 {
    var v = 0.0;
    var a = 0.5;
    var q = p;
    for (var i = 0; i < 5; i++) {
        v += a * noise(q);
        q = q * 2.03 + vec2<f32>(17.0, 9.0);
        a *= 0.5;
    }
    return v;
}

// The island: a noisy mound in the middle, a sea floor falling away.
fn terrain_height(p: vec2<f32>) -> f32 {
    let r = length(p + vec2<f32>(6.0, -4.0)) / 38.0;
    let mound = (1.0 - smoothstep(0.1, 1.0, r)) * 9.0;
    let detail = (fbm(p * 0.09) - 0.5) * 7.0 * (1.0 - smoothstep(0.3, 1.3, r));
    return mound + detail - 2.5 - smoothstep(0.8, 2.5, r) * 6.0;
}

fn sky(dir: vec3<f32>) -> vec3<f32> {
    let up = clamp(dir.y, 0.0, 1.0);
    var col = mix(vec3<f32>(0.68, 0.78, 0.88), vec3<f32>(0.20, 0.40, 0.66), pow(up, 0.45));
    let s = max(dot(dir, scene.sun.xyz), 0.0);
    col += vec3<f32>(1.0, 0.85, 0.62) * (pow(s, 1500.0) * 8.0 + pow(s, 12.0) * 0.3);
    return col;
}

fn tone(c: vec3<f32>) -> vec3<f32> {
    return c / (c + vec3<f32>(0.6)) * 1.6;
}

fn view_ray(pos: vec4<f32>) -> vec3<f32> {
    let ndc = vec2<f32>(pos.x / scene.resolution.x * 2.0 - 1.0, 1.0 - pos.y / scene.resolution.y * 2.0);
    let far = scene.inv_view_proj * vec4<f32>(ndc, 1.0, 1.0);
    return normalize(far.xyz / far.w - scene.camera.xyz);
}

struct Fullscreen {
    @builtin(position) position: vec4<f32>,
};

@vertex
fn vs_fullscreen(@builtin(vertex_index) i: u32) -> Fullscreen {
    let uv = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u));
    var out: Fullscreen;
    out.position = vec4<f32>(uv * 2.0 - 1.0, 1.0, 1.0);
    return out;
}

// ---------------------------------------------------------------- sky --

@fragment
fn fs_sky(in: Fullscreen) -> @location(0) vec4<f32> {
    let dir = view_ray(in.position);
    return vec4<f32>(sky(vec3<f32>(dir.x, max(dir.y, 0.0), dir.z)), 1.0);
}

// ------------------------------------------------------------ terrain --

struct TerrainOut {
    @builtin(position) position: vec4<f32>,
    @location(0) world: vec3<f32>,
    @location(1) normal: vec3<f32>,
};

@vertex
fn vs_terrain(@location(0) grid: vec2<f32>) -> TerrainOut {
    let e = 0.5;
    let h = terrain_height(grid);
    let dx = terrain_height(grid + vec2<f32>(e, 0.0)) - h;
    let dz = terrain_height(grid + vec2<f32>(0.0, e)) - h;
    var out: TerrainOut;
    out.world = vec3<f32>(grid.x, h, grid.y);
    out.normal = normalize(vec3<f32>(-dx, e, -dz));
    out.position = scene.view_proj * vec4<f32>(out.world, 1.0);
    return out;
}

@fragment
fn fs_terrain(in: TerrainOut) -> @location(0) vec4<f32> {
    let n = normalize(in.normal);
    let h = in.world.y;
    let steep = 1.0 - n.y;
    let sand = vec3<f32>(0.76, 0.69, 0.52);
    let grass = vec3<f32>(0.24, 0.40, 0.17);
    let rock = vec3<f32>(0.42, 0.39, 0.36);
    let wet = vec3<f32>(0.40, 0.36, 0.28);
    var albedo = mix(sand, grass, smoothstep(1.2, 2.2, h + fbm(in.world.xz * 0.3)));
    albedo = mix(albedo, rock, smoothstep(0.35, 0.55, steep));
    albedo = mix(wet, albedo, smoothstep(-0.6, 0.6, h));   // darker below the waterline
    let light = max(dot(n, scene.sun.xyz), 0.0);
    let col = albedo * (light * vec3<f32>(1.0, 0.95, 0.85) * 1.1 + vec3<f32>(0.28, 0.34, 0.42));
    return vec4<f32>(col, 1.0);
}

// ---------------------------------------------------------- composite --

@fragment
fn fs_composite(in: Fullscreen) -> @location(0) vec4<f32> {
    let c = textureLoad(scene_color, vec2<i32>(in.position.xy), 0).rgb;
    return vec4<f32>(tone(c), 1.0);
}

// -------------------------------------------------------------- water --

struct WaterOut {
    @builtin(position) position: vec4<f32>,
    @location(0) world: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) crest: f32,
};

@vertex
fn vs_water(@location(0) grid: vec2<f32>) -> WaterOut {
    let t = scene.camera.w;
    // Waves calm down over the shallows.
    let depth = max(-terrain_height(grid), 0.0);
    let calm = smoothstep(0.0, 5.0, depth) * 0.85 + 0.15;
    var offset = vec3<f32>(0.0);
    var normal = vec3<f32>(0.0, 1.0, 0.0);
    var crest = 0.0;
    var len = 26.0;
    var amp = 0.55 * scene.params.x * calm;
    var angle = 0.35;
    let waves = 8;
    for (var i = 0; i < waves; i++) {
        let dir = vec2<f32>(cos(angle), sin(angle));
        let k = 2.0 * PI / len;
        let c = sqrt(G / k);
        let q = scene.params.y / max(k * amp * f32(waves), 1e-4);
        let f = k * dot(dir, grid) - k * c * t;
        let s = sin(f);
        let co = cos(f);
        offset += vec3<f32>(q * amp * dir.x * co, amp * s, q * amp * dir.y * co);
        let wa = k * amp;
        normal -= vec3<f32>(dir.x * wa * co, q * wa * s, dir.y * wa * co);
        crest += q * wa * s;
        len *= 0.73;
        amp *= 0.66;
        angle += 2.39996;
    }
    var out: WaterOut;
    out.world = vec3<f32>(grid.x + offset.x, offset.y, grid.y + offset.z);
    out.normal = normal;
    out.crest = crest;
    out.position = scene.view_proj * vec4<f32>(out.world, 1.0);
    return out;
}

// World position of whatever the scene drew at pixel `p`.
fn scene_point(p: vec2<i32>) -> vec3<f32> {
    let d = textureLoad(scene_depth, p, 0);
    let ndc = vec2<f32>(
        (f32(p.x) + 0.5) / scene.resolution.x * 2.0 - 1.0,
        1.0 - (f32(p.y) + 0.5) / scene.resolution.y * 2.0,
    );
    let w = scene.inv_view_proj * vec4<f32>(ndc, d, 1.0);
    return w.xyz / w.w;
}

@fragment
fn fs_water(in: WaterOut) -> @location(0) vec4<f32> {
    let n = normalize(in.normal);
    let eye = scene.camera.xyz;
    let view = normalize(eye - in.world);
    let size = vec2<i32>(scene.resolution.xy) - vec2<i32>(1);
    let pixel = vec2<i32>(in.position.xy);

    // How much water the view ray crosses before hitting the ground.
    let ground = scene_point(pixel);
    let thickness = select(60.0, distance(ground, in.world), textureLoad(scene_depth, pixel, 0) < 1.0);

    // Refraction: look up the scene slightly displaced by the wave normal.
    let shift = vec2<i32>(n.xz * 40.0 * clamp(thickness * 0.2, 0.0, 1.0));
    let refracted_px = clamp(pixel + shift, vec2<i32>(0), size);
    var refracted = textureLoad(scene_color, refracted_px, 0).rgb;
    // Only refract things that are actually under the water.
    if (textureLoad(scene_depth, refracted_px, 0) < in.position.z) {
        refracted = textureLoad(scene_color, pixel, 0).rgb;
    }

    // Absorption: red fades first, so depth turns the water blue-green.
    let murk = mix(0.9, 0.05, scene.params.z);
    let transmit = exp(-thickness * murk * vec3<f32>(0.55, 0.16, 0.10));
    let deep = vec3<f32>(0.02, 0.10, 0.16);
    let body = refracted * transmit + deep * (vec3<f32>(1.0) - transmit);

    let fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(n, view), 0.0), 5.0);
    let reflected = sky(reflect(-view, n));
    var col = mix(body, reflected, fresnel);

    // Foam: where the water is thin (shore) and on sharp crests.
    let t = scene.camera.w;
    let pattern = fbm(in.world.xz * 0.8 + vec2<f32>(t * 0.4, -t * 0.3));
    let shore = (1.0 - smoothstep(0.0, 0.9, thickness)) * smoothstep(0.35, 0.7, pattern + 0.25);
    let crest = smoothstep(0.55, 0.95, in.crest) * smoothstep(0.4, 0.8, pattern);
    col = mix(col, vec3<f32>(0.95), clamp(shore + crest * 0.7, 0.0, 1.0));

    // Haze into the horizon.
    let dist = length(eye - in.world);
    col = mix(col, sky(normalize(vec3<f32>(-view.x, 0.0, -view.z))), 1.0 - exp(-dist * 0.004));
    return vec4<f32>(tone(col), 1.0);
}
