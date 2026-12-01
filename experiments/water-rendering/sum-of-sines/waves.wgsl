// Sum of Sines: a height field made of directional sine waves, ray-marched
// from the orbit camera. Based on the classic "sum of sines" water model
// (GPU Gems, chapter 1): each wave has its own direction, wavelength and
// speed, and the surface height is their sum.
//
// Provided by Sim Lab: `frame` (resolution, time, camera matrices) and
// `params` (amplitude, wavelength, speed, waves, deep).

const PI: f32 = 3.14159265;
const G: f32 = 9.81;

// Height and its slope (dh/dx, dh/dz) at point p.
fn surface(p: vec2<f32>, t: f32) -> vec3<f32> {
    var h = 0.0;
    var slope = vec2<f32>(0.0);
    var amp = params.amplitude;
    var len = params.wavelength;
    // A fixed spread of directions; each octave is shorter and weaker.
    var angle = 0.4;
    for (var i = 0; i < params.waves; i++) {
        let dir = vec2<f32>(cos(angle), sin(angle));
        let k = 2.0 * PI / len;
        let speed = sqrt(G / k) * params.speed;   // deep-water dispersion
        let phase = k * (dot(dir, p) - speed * t);
        h += amp * sin(phase);
        slope += amp * k * cos(phase) * dir;
        amp *= 0.72;
        len *= 0.71;
        angle += 2.39996;  // golden angle: spreads directions evenly
    }
    return vec3<f32>(h, slope);
}

fn sky(dir: vec3<f32>, sun: vec3<f32>) -> vec3<f32> {
    let up = clamp(dir.y, 0.0, 1.0);
    var col = mix(vec3<f32>(0.62, 0.74, 0.86), vec3<f32>(0.16, 0.36, 0.62), pow(up, 0.5));
    let s = max(dot(dir, sun), 0.0);
    col += vec3<f32>(1.0, 0.85, 0.6) * (pow(s, 900.0) * 6.0 + pow(s, 8.0) * 0.25);
    return col;
}

@fragment
fn fs_main(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    let res = frame.resolution.xy;
    let t = frame.time.x;
    // Ray from the camera through this pixel (clip space has y up).
    let ndc = vec2<f32>(pos.x / res.x * 2.0 - 1.0, 1.0 - pos.y / res.y * 2.0);
    let far = frame.inverse_view_projection * vec4<f32>(ndc, 1.0, 1.0);
    let origin = frame.camera.xyz;
    let dir = normalize(far.xyz / far.w - origin);
    let sun = normalize(vec3<f32>(0.5, 0.35, -0.8));

    if (dir.y > -0.001) {
        return vec4<f32>(sky(dir, sun), 1.0);
    }

    // March the height field: start at the top of the wave envelope and
    // step by the vertical gap, then refine with bisection.
    let top = params.amplitude * 2.0;
    var dist = max((origin.y - top) / -dir.y, 0.0);
    var hit = false;
    for (var i = 0; i < 160; i++) {
        let p = origin + dir * dist;
        let gap = p.y - surface(p.xz, t).x;
        if (gap < 0.002 * dist) {
            hit = true;
            break;
        }
        dist += max(gap * 0.6, 0.01);
        if (dist > 400.0) {
            break;
        }
    }
    if (!hit) {
        return vec4<f32>(sky(dir, sun), 1.0);
    }

    let p = origin + dir * dist;
    let s = surface(p.xz, t);
    let n = normalize(vec3<f32>(-s.y, 1.0, -s.z));
    let view = -dir;

    // Fresnel (Schlick) blends the deep colour with the reflected sky.
    let fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(n, view), 0.0), 5.0);
    let reflected = sky(reflect(dir, n), sun);
    let scatter = params.deep + vec3<f32>(0.02, 0.09, 0.09) * max(s.x / max(top, 0.001) + 0.5, 0.0);
    var col = mix(scatter, reflected, fresnel);

    // Fade into the horizon haze.
    let haze = 1.0 - exp(-dist * 0.012);
    col = mix(col, sky(vec3<f32>(dir.x, 0.0, dir.z), sun), haze);

    // Display-ready output: a simple tone curve.
    col = col / (col + vec3<f32>(0.6)) * 1.6;
    return vec4<f32>(col, 1.0);
}
