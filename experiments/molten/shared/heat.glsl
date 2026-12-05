// What every Molten algorithm shares: the colour of thermal glow (a
// blackbody's spectrum seen through the eye's colour matching functions),
// the colour of thin oxide films (temper colours), a dark workshop to see
// the glow in, and the tone mapping. Every algorithm declares `exposure`
// (in stops).
//
// Everything warm glows: Planck's law gives the light a perfect emitter
// ("blackbody") sends out at each wavelength. Below about 800 K almost all
// of it is infrared; from there the visible part grows enormously fast
// (about 60 million times brighter from 800 K to 2000 K, measured with the
// curves below) and shifts from dull red through orange and yellow towards
// white. So a picture of hot metal must clip its hottest parts, as a
// photograph does; `exposure` chooses which temperatures land in range.

const float PI = 3.14159265;
const int SAMPLES = 16;

struct Ray {
    vec3 origin;
    vec3 dir;
};

Ray cameraRay(vec2 pixel) {
    vec2 ndc = pixel / iResolution.xy * 2.0 - 1.0;
    vec4 far = inverseViewProjection * vec4(ndc, 1.0, 1.0);
    return Ray(cameraPosition, normalize(far.xyz / far.w - cameraPosition));
}

// Wyman, Sloan and Shirley's fit of the CIE 1931 colour matching functions.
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

vec3 xyzToRgb(vec3 c) {
    return vec3(3.2406 * c.x - 1.5372 * c.y - 0.4986 * c.z, -0.9689 * c.x + 1.8758 * c.y + 0.0415 * c.z,
        0.0557 * c.x - 0.2040 * c.y + 1.0570 * c.z);
}

// Planck's law, up to a constant: spectral radiance at `nm` for a body at
// `kelvin`, with the second radiation constant hc/k = 14388 µm·K.
float planck(float nm, float kelvin) {
    float um = nm / 1000.0;
    return 1.0 / (um * um * um * um * um * (exp(14388.0 / (um * kelvin)) - 1.0));
}

vec3 planckXYZ(float kelvin) {
    vec3 xyz = vec3(0.0);
    for (int i = 0; i < SAMPLES; i++) {
        float nm = 380.0 + 400.0 * (float(i) + 0.5) / float(SAMPLES);
        xyz += cie(nm) * planck(nm, kelvin);
    }
    return xyz;
}

// The glow of a body at `celsius`, in linear sRGB, scaled so that a
// blackbody at 1000 K has luminance 1 (times 2^exposure). Real surfaces emit
// less than a blackbody: `emissivity` (0..1).
vec3 glow(float celsius, float emissivity) {
    float kelvin = celsius + 273.15;
    if (kelvin < 600.0) {
        return vec3(0.0);
    }
    vec3 rgb = max(xyzToRgb(planckXYZ(kelvin)), 0.0) / planckXYZ(1000.0).y;
    return rgb * emissivity * exp2(exposure);
}

// The reflectance of a thin transparent film (index n2, thickness `nm`) on
// a substrate (n3), for incidence cosine cos1: the Airy formula per
// wavelength and polarisation, through the colour matching functions (as in
// Shading Models' thin film). Oxide on steel: n2 ≈ 2.5, n3 ≈ 3.
vec3 thinFilm(float nm, float n2, float n3, float cos1) {
    float sin1 = sqrt(max(1.0 - cos1 * cos1, 0.0));
    float cos2 = sqrt(max(1.0 - sin1 * sin1 / (n2 * n2), 0.0));
    float cos3 = sqrt(max(1.0 - sin1 * sin1 / (n3 * n3), 0.0));
    vec2 r12 = vec2((cos1 - n2 * cos2) / (cos1 + n2 * cos2), (n2 * cos1 - cos2) / (n2 * cos1 + cos2));
    vec2 r23 = vec2((n2 * cos2 - n3 * cos3) / (n2 * cos2 + n3 * cos3), (n3 * cos2 - n2 * cos3) / (n3 * cos2 + n2 * cos3));
    vec3 xyz = vec3(0.0);
    vec3 white = vec3(0.0);
    for (int i = 0; i < SAMPLES; i++) {
        float lambda = 400.0 + 300.0 * (float(i) + 0.5) / float(SAMPLES);
        float c = cos(4.0 * PI * n2 * nm * cos2 / lambda);
        vec2 num = r12 * r12 + r23 * r23 + 2.0 * r12 * r23 * c;
        vec2 den = 1.0 + r12 * r12 * r23 * r23 + 2.0 * r12 * r23 * c;
        vec3 w = cie(lambda);
        xyz += w * 0.5 * (num.x / den.x + num.y / den.y);
        white += w;
    }
    return max(xyzToRgb(xyz) / xyzToRgb(white), 0.0);
}

// A dim workshop: a dark warm gradient, a large softbox overhead (polished
// metal shows its temper colours only in what it reflects, so it needs
// something bright to reflect) and a window strip high on one side.
vec3 workshop(vec3 d) {
    vec3 col = mix(vec3(0.01, 0.008, 0.007), vec3(0.05, 0.05, 0.055), smoothstep(-0.3, 0.8, d.y));
    col += vec3(1.0, 0.98, 0.95) * smoothstep(0.5, 0.7, d.y);
    float around = atan(d.x, -d.z);
    col += vec3(0.5, 0.55, 0.65) * smoothstep(0.12, 0.08, abs(around + 1.2)) * smoothstep(0.1, 0.25, d.y) * smoothstep(0.7, 0.5, d.y);
    return col;
}

vec3 finish(vec3 col) {
    col = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);
    return pow(col, vec3(1.0 / 2.2));
}

float hash12(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = p - i;
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y);
}
