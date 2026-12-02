// The Mandelbrot set, drawn by escape time in a pannable plane.
//
// For every pixel, c is the plane point under it (`plane_point`, set up by
// [shader] plane in algorithm.toml: drag pans, scroll zooms). The orbit
// z₀ = 0, zₙ₊₁ = zₙ² + c either stays bounded (c is in the set) or escapes
// to infinity; outside, the colour comes from how many steps escaping took.
// See README.md for the maths.
//
// Provided by Sim Lab: `frame` (resolution, plane view), `params` (the
// manifest's [[params]]: iterations, colouring, palette, density,
// antialias, interior) and `plane_point(pixel)`.

// Escape radius. Far larger than the 2 that proves escape, so the smooth
// iteration count below is accurate (the error shrinks like 1/log R).
const BAILOUT: f32 = 256.0;

// What an orbit did: its smoothed escape count (negative when it never
// escaped within the iteration limit) and a distance estimate to the set.
struct Orbit {
    n: f32,
    distance: f32,
}

fn mul(a: vec2<f32>, b: vec2<f32>) -> vec2<f32> {
    return vec2<f32>(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
}

fn iterate(c: vec2<f32>) -> Orbit {
    // Most of the interior lies in the main cardioid and the period-2 bulb,
    // where the orbit never escapes. Testing for them skips the full
    // iteration count on those pixels.
    let x = c.x - 0.25;
    let q = x * x + c.y * c.y;
    if (q * (q + x) <= 0.25 * c.y * c.y || (c.x + 1.0) * (c.x + 1.0) + c.y * c.y <= 0.0625) {
        return Orbit(-1.0, 0.0);
    }
    var z = vec2<f32>(0.0, 0.0);
    // dz/dc, carried along for the distance estimate: dz' = 2·z·dz + 1.
    var dz = vec2<f32>(0.0, 0.0);
    for (var i = 0; i < params.iterations; i++) {
        dz = 2.0 * mul(z, dz) + vec2<f32>(1.0, 0.0);
        z = mul(z, z) + c;
        let r2 = dot(z, z);
        if (r2 > BAILOUT * BAILOUT) {
            let r = sqrt(r2);
            // Continuous escape count: log₂(log|z|) grows by exactly one per
            // step far from the set, so subtracting it removes the bands.
            let n = f32(i) + 1.0 - log2(log(r));
            // Distance estimate (Milnor, Thurston): |z|·log|z| / |dz/dc|,
            // halved to stay a lower bound.
            let d = 0.5 * r * log(r) / length(dz);
            return Orbit(n, d);
        }
    }
    return Orbit(-1.0, 0.0);
}

// Cosine palettes (Inigo Quilez): a + b·cos(2π(c·t + d)), smooth and
// periodic, so colour can cycle forever as the count grows. Each starts
// dark at t = 0 (orbits that escape at once, far from the set).
fn palette(t: f32) -> vec3<f32> {
    let tau = 6.2831853;
    switch params.palette {
        case 1: {
            // Fire: black-red-orange-yellow, cycling.
            return vec3<f32>(0.5, 0.25, 0.1) + vec3<f32>(0.5, 0.35, 0.15) * cos(tau * (vec3<f32>(1.0, 1.0, 1.0) * t + vec3<f32>(0.5, 0.58, 0.68)));
        }
        case 2: {
            // Electric: violet, magenta and cyan.
            return vec3<f32>(0.5, 0.5, 0.5) + vec3<f32>(0.5, 0.5, 0.5) * cos(tau * (vec3<f32>(1.0, 1.0, 1.0) * t + vec3<f32>(0.3, 0.2, 0.2)));
        }
        default: {
            // Ocean: deep blue through teal to near white.
            return vec3<f32>(0.18, 0.38, 0.58) + vec3<f32>(0.18, 0.36, 0.44) * cos(tau * (vec3<f32>(1.0, 1.0, 1.0) * t + vec3<f32>(0.6, 0.6, 0.6)));
        }
    }
}

// The colour of one sample point.
fn shade(c: vec2<f32>, pixel: f32) -> vec3<f32> {
    let orbit = iterate(c);
    if (orbit.n < 0.0) {
        return params.interior;
    }
    switch params.colouring {
        case 1: {
            // Bands: whole iteration counts, the classic stepped look.
            return palette(floor(orbit.n) * params.density * 0.1);
        }
        case 2: {
            // Distance: bright within a pixel or two of the set, with a
            // softer halo further out, which draws its thin filaments at
            // any zoom. The hue still follows the escape count.
            let tint = palette((log2(orbit.n + 1.0) - 1.3) * params.density * 0.35 + 0.45);
            let bright = tint / max(max(tint.r, tint.g), max(tint.b, 0.25));
            let edge = exp(-orbit.distance / (1.5 * pixel)) + 0.35 * exp(-orbit.distance / (25.0 * pixel));
            return mix(params.interior, bright, clamp(edge, 0.0, 1.0));
        }
        default: {
            // Smooth: the continuous count on a log scale, so bands are
            // evenly spaced however deep the zoom; orbits that escape at
            // once (n ≈ 1.5, far from the set) start the palette, dark.
            return palette((log2(orbit.n + 1.0) - 1.3) * params.density * 0.35);
        }
    }
}

@fragment
fn fs_main(@builtin(position) position: vec4<f32>) -> @location(0) vec4<f32> {
    // One pixel in plane units: the view's height over the pane's height.
    let pixel = frame.plane.z / frame.resolution.y;
    var colour = vec3<f32>(0.0);
    if (params.antialias != 0) {
        // Four samples on a rotated grid within the pixel.
        let offsets = array<vec2<f32>, 4>(
            vec2<f32>(-0.375, -0.125), vec2<f32>(0.125, -0.375),
            vec2<f32>(0.375, 0.125), vec2<f32>(-0.125, 0.375),
        );
        for (var s = 0; s < 4; s++) {
            colour += shade(plane_point(position.xy + offsets[s]), pixel);
        }
        colour *= 0.25;
    } else {
        colour = shade(plane_point(position.xy), pixel);
    }
    return vec4<f32>(colour, 1.0);
}
