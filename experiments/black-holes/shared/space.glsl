// What every Black Holes algorithm shares: the camera ray, the starfield,
// the accretion disk's light, and the tone mapping. Only how a ray travels
// differs between the algorithms, so a linked comparison isolates the
// bending of light.
//
// Units: G = c = 1 and the black hole's mass M = 1, so lengths are in units
// of M (1.5 km for the Sun's mass, 6 million km for the Milky Way's central
// black hole): the event horizon is at r = 2, the photon sphere at r = 3,
// and the innermost stable circular orbit (where the disk ends) at r = 6.

const float PI = 3.14159265;
const float HORIZON = 2.0;
// Rays passing closer than this impact parameter (3√3) are captured.
const float CRITICAL = 5.19615242;
const float DISK_INNER = 6.0;

struct Ray {
    vec3 origin;
    vec3 dir;
};

Ray cameraRay(vec2 pixel) {
    vec2 ndc = pixel / iResolution.xy * 2.0 - 1.0;
    vec4 far = inverseViewProjection * vec4(ndc, 1.0, 1.0);
    return Ray(cameraPosition, normalize(far.xyz / far.w - cameraPosition));
}

float hash12(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}

vec3 hash32(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yxz + 33.33);
    return fract((q.xxy + q.yzz) * q.zyx);
}

float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = p - i;
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y);
}

// ---- Light from hot gas: Planck's law through the eye's colour matching
// functions (Wyman, Sloan and Shirley's fit of CIE 1931), as in Molten Rock
// and Metal.

float lobe(float x, float mu, float below, float above) {
    float u = (x - mu) / (x < mu ? below : above);
    return exp(-0.5 * u * u);
}

vec3 cie(float nm) {
    return vec3(
        1.056 * lobe(nm, 599.8, 37.9, 31.0) + 0.362 * lobe(nm, 442.0, 16.0, 26.7) - 0.065 * lobe(nm, 501.1, 20.4, 26.2),
        0.821 * lobe(nm, 568.8, 46.9, 40.5) + 0.286 * lobe(nm, 530.9, 16.3, 31.1),
        1.217 * lobe(nm, 437.0, 11.8, 36.0) + 0.681 * lobe(nm, 459.0, 26.0, 13.8));
}

// A blackbody's colour at `kelvin`, in linear sRGB, with luminance 1.
vec3 blackbodyColour(float kelvin) {
    vec3 xyz = vec3(0.0);
    for (int i = 0; i < 12; i++) {
        float nm = 380.0 + 400.0 * (float(i) + 0.5) / 12.0;
        float um = nm / 1000.0;
        xyz += cie(nm) / (um * um * um * um * um * (exp(14388.0 / (um * kelvin)) - 1.0));
    }
    xyz /= max(xyz.y, 1e-30);
    vec3 rgb = vec3(3.2406 * xyz.x - 1.5372 * xyz.y - 0.4986 * xyz.z, -0.9689 * xyz.x + 1.8758 * xyz.y + 0.0415 * xyz.z,
        0.0557 * xyz.x - 0.2040 * xyz.y + 1.0570 * xyz.z);
    return max(rgb, 0.0);
}

// ---- The accretion disk: a thin disk of gas in the plane y = 0, orbiting
// in circles (counter-clockwise seen from +y) from r = 6 to `outer`.
//
// Its temperature follows the thin-disk profile (Shakura and Sunyaev 1973;
// Page and Thorne 1974): T ∝ r^(−3/4) (1 − √(6/r))^(1/4), hottest just
// outside the inner edge, scaled so the hottest point is `temperature`.
//
// What reaches the camera is shifted by g = E_observed / E_emitted. Gas at
// radius r moves at Ω = √(1/r³) and its clock runs slow by √(1 − 3/r)
// (gravity and motion together), so g = √(1 − 3/r) / (1 − Ω L), where L is
// the light's angular momentum about the disk's axis: light leaving gas
// that moves towards the camera is blueshifted. A blackbody seen shifted by
// g is a blackbody at g·T, and its brightness scales as (gT)⁴: the
// approaching side is bluer and much brighter (Doppler beaming).
// `shifts` off draws the gas as if it were at rest (g = 1).

float diskTemperature(float r) {
    // The profile peaks at r = (49/36)·6 ≈ 8.17, where it is 0.1273.
    float t = pow(r, -0.75) * pow(max(1.0 - sqrt(DISK_INNER / r), 0.0), 0.25);
    return temperature * t / 0.1273;
}

// Light from the disk at point `p` (r between the edges), for a ray whose
// light has angular momentum `L` about the y axis.
vec3 diskLight(vec3 p, float L) {
    float r = length(p.xz);
    float T = diskTemperature(r);
    float g = 1.0;
    if (shifts == 1) {
        float omega = sqrt(1.0 / (r * r * r));
        g = sqrt(max(1.0 - 3.0 / r, 1e-4)) / (1.0 - omega * L);
    }
    if (show == 1) {
        // Redshift view: blue where light is shifted up, red where down.
        return g > 1.0 ? mix(vec3(0.3), vec3(0.2, 0.5, 1.0), clamp((g - 1.0) * 2.0, 0.0, 1.0))
                       : mix(vec3(0.3), vec3(1.0, 0.25, 0.1), clamp((1.0 - g) * 2.0, 0.0, 1.0));
    }
    float Tobs = T * g;
    // Brightness ∝ T⁴, relative to the hottest gas at rest; a little
    // streaky texture, turning with the gas.
    // (Noise read around a circle, so it has no seam where the angle wraps.)
    float angle = atan(p.z, p.x) + iTime * 0.3 * pow(r / DISK_INNER, -1.5);
    float streaks = 0.75 + 0.5 * noise(vec2(cos(angle), sin(angle)) * 3.0 + vec2(r * 1.5, r * 0.4));
    float edge = smoothstep(DISK_INNER, DISK_INNER + 0.3, r) * smoothstep(outer, outer - 1.0, r);
    return blackbodyColour(max(Tobs, 800.0)) * pow(Tobs / temperature, 4.0) * streaks * edge * exp2(exposure);
}

// Where a straight segment from `a` to `b` crosses the disk's plane within
// the disk, as a fraction along it, or −1.
float diskCrossing(vec3 a, vec3 b) {
    if (a.y * b.y > 0.0 || a.y == b.y) {
        return -1.0;
    }
    float t = a.y / (a.y - b.y);
    float r = length(mix(a, b, t).xz);
    return r > DISK_INNER && r < outer ? t : -1.0;
}

// ---- The sky: stars in cells of direction space, with a faint band of
// the galaxy. `blur` is the pixel's angular size along the final direction
// (from fwidth), so stars stay one or two pixels wide wherever lensing
// stretches or squeezes the sky.

vec3 stars(vec3 d, float blur) {
    float lat = asin(clamp(d.y, -1.0, 1.0));
    float lon = atan(d.z, d.x);
    vec3 col = vec3(0.0);
    const float CELLS = 140.0;
    vec2 q = vec2(lon / PI, lat / PI * 2.0) * CELLS;
    vec2 cell = floor(q);
    for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
            vec2 c = cell + vec2(i, j);
            vec3 h = hash32(c);
            if (h.z > 0.22) {
                continue;
            }
            vec2 star = c + 0.2 + 0.6 * h.xy;
            // Angular distance on the sphere, roughly (cells are not square
            // near the poles; good enough for points of light).
            vec2 off = (q - star) / CELLS * PI * vec2(cos(lat), 0.5);
            // Where lensing magnifies the sky hugely (near the rings), a
            // star smeared over the whole footprint is only a faint smudge:
            // cap the blur and let it stay a point.
            float size = clamp(blur, 0.0004, 0.003);
            float bright = pow(h.z / 0.22, 6.0) * 2.5 + 0.05;
            vec3 tint = blackbodyColour(3000.0 + 9000.0 * hash12(c + 7.0));
            col += tint * bright * exp(-dot(off, off) / (2.0 * size * size)) * (0.0004 * 0.0004) / (size * size);
        }
    }
    // The galaxy: a band around a tilted great circle, mottled with dust.
    vec3 axis = normalize(vec3(0.3, 1.0, 0.45));
    float band = exp(-pow(dot(d, axis), 2.0) / 0.02);
    float dust = noise(vec2(lon * 8.0, lat * 20.0)) * noise(vec2(lon * 23.0, lat * 51.0));
    col += vec3(0.5, 0.55, 0.7) * band * (0.04 + 0.08 * dust);
    return col;
}

vec3 finish(vec3 col) {
    col = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);
    return pow(col, vec3(1.0 / 2.2));
}
