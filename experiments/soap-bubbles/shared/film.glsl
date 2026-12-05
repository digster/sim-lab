// What every soap-bubble algorithm shares: the colour a soap film reflects
// (thin-film interference), the studio the bubbles float in, and a few
// helpers. Listed in each manifest as "../shared/film.glsl".
//
// A soap film is a sheet of water (n = 1.33) a few hundred nanometres thick
// with air on both sides. Light reflects off its front and its back; the
// two waves meet again with a phase difference that depends on the
// thickness and the wavelength, so some colours add up and others cancel.
// The optics below are the same as Shading Models' thin-film shader
// (../../shading-models/thin-film/material.frag): the Airy formula per
// wavelength and polarisation, summed over 16 wavelengths with the CIE
// colour matching functions.

const float PI = 3.14159265;
const float SOAP = 1.33;
const int WAVELENGTHS = 16;

struct Ray {
    vec3 origin;
    vec3 dir;
};

Ray cameraRay(vec2 pixel) {
    vec2 ndc = pixel / iResolution.xy * 2.0 - 1.0;
    vec4 far = inverseViewProjection * vec4(ndc, 1.0, 1.0);
    return Ray(cameraPosition, normalize(far.xyz / far.w - cameraPosition));
}

// Wyman, Sloan and Shirley's (2013) multi-lobe fit of the CIE 1931
// colour matching functions.
float lobe(float x, float mu, float below, float above) {
    float t = (x - mu) / (x < mu ? below : above);
    return exp(-0.5 * t * t);
}

vec3 cie(float lambda) {
    float x = 1.056 * lobe(lambda, 599.8, 37.9, 31.0) + 0.362 * lobe(lambda, 442.0, 16.0, 26.7)
        - 0.065 * lobe(lambda, 501.1, 20.4, 26.2);
    float y = 0.821 * lobe(lambda, 568.8, 46.9, 40.5) + 0.286 * lobe(lambda, 530.9, 16.3, 31.1);
    float z = 1.217 * lobe(lambda, 437.0, 11.8, 36.0) + 0.681 * lobe(lambda, 459.0, 26.0, 13.8);
    return vec3(x, y, z);
}

// CIE XYZ to linear sRGB (D65).
vec3 xyzToRgb(vec3 c) {
    return vec3(
        3.2406 * c.x - 1.5372 * c.y - 0.4986 * c.z,
        -0.9689 * c.x + 1.8758 * c.y + 0.0415 * c.z,
        0.0557 * c.x - 0.2040 * c.y + 1.0570 * c.z);
}

// Reflectance of one interface for both polarisations: amplitude
// coefficients (their sign carries the half-wave phase flip).
vec2 amplitudes(float na, float nb, float cosA, float cosB) {
    float rs = (na * cosA - nb * cosB) / (na * cosA + nb * cosB);
    float rp = (nb * cosA - na * cosB) / (nb * cosA + na * cosB);
    return vec2(rs, rp);
}

// The film's reflectance at one wavelength (nm), for incidence cosine cos1.
float filmReflectance(float lambda, float d, float n2, float n3, float cos1) {
    float n1 = 1.0;
    float sin1 = sqrt(max(1.0 - cos1 * cos1, 0.0));
    float sin2 = n1 / n2 * sin1;
    float cos2 = sqrt(max(1.0 - sin2 * sin2, 0.0));
    float sin3 = n1 / n3 * sin1;
    float cos3 = sqrt(max(1.0 - sin3 * sin3, 0.0));
    vec2 r12 = amplitudes(n1, n2, cos1, cos2);
    vec2 r23 = amplitudes(n2, n3, cos2, cos3);
    float delta = 2.0 * PI / lambda * 2.0 * n2 * d * cos2;
    float c = cos(delta);
    // Airy: |r12 + r23 e^{iδ}|² / |1 + r12 r23 e^{iδ}|², per polarisation.
    vec2 num = r12 * r12 + r23 * r23 + 2.0 * r12 * r23 * c;
    vec2 den = 1.0 + r12 * r12 * r23 * r23 + 2.0 * r12 * r23 * c;
    vec2 r = num / den;
    return 0.5 * (r.x + r.y); // unpolarised light
}

// The film's reflectance as a colour: R(λ) integrated against the colour
// matching functions, white-balanced so that R = 1 everywhere is white.
vec3 filmColour(float d, float n2, float n3, float cos1) {
    vec3 xyz = vec3(0.0);
    vec3 white = vec3(0.0);
    for (int i = 0; i < WAVELENGTHS; i++) {
        float lambda = 400.0 + 300.0 * (float(i) + 0.5) / float(WAVELENGTHS);
        vec3 w = cie(lambda);
        xyz += w * filmReflectance(lambda, d, n2, n3, cos1);
        white += w;
    }
    return max(xyzToRgb(xyz) / xyzToRgb(white), 0.0);
}

// The reflectance of a soap film `nm` nanometres thick, seen at incidence
// cosine `cosi`, as a linear RGB colour (air on both sides).
vec3 soapFilm(float nm, float cosi) {
    return filmColour(max(nm, 0.0), SOAP, 1.0, clamp(cosi, 0.0, 1.0));
}

// Where a ray meets a sphere: the near and far distances, or (−1, −1).
vec2 sphereHits(Ray ray, vec3 centre, float radius) {
    vec3 o = ray.origin - centre;
    float b = dot(o, ray.dir);
    float c = dot(o, o) - radius * radius;
    float disc = b * b - c;
    if (disc < 0.0) {
        return vec2(-1.0);
    }
    float s = sqrt(disc);
    return vec2(-b - s, -b + s);
}

// ---------------------------------------------------------------- the studio

// A dark studio: a deep blue-grey backdrop with out-of-focus lights in it,
// a large softbox up and to the left, a tall strip light on the right and
// a warm bounce from below. A bubble shows its colours only where it
// reflects something bright, so the softboxes are what you see the film
// in.
vec3 environment(vec3 d) {
    vec3 col = mix(vec3(0.012, 0.014, 0.02), vec3(0.03, 0.035, 0.05), smoothstep(-0.4, 0.6, d.y));
    // The softbox: a rounded square of directions.
    vec3 box = normalize(vec3(-0.55, 0.6, 0.55));
    vec3 bu = normalize(cross(box, vec3(0.0, 1.0, 0.0)));
    vec3 bv = cross(bu, box);
    vec2 q = vec2(dot(d, bu), dot(d, bv)) / max(dot(d, box), 1e-3);
    float inBox = step(0.0, dot(d, box)) * smoothstep(0.42, 0.38, max(abs(q.x), abs(q.y)));
    col += vec3(2.6, 2.55, 2.45) * inBox;
    // The strip on the right.
    float around = atan(d.x, -d.z);
    float strip = smoothstep(0.07, 0.05, abs(around - 1.9)) * smoothstep(0.5, 0.4, abs(d.y - 0.1));
    col += vec3(1.3, 1.6, 2.0) * strip;
    // Warm light from below, as from a lit floor far away.
    col += vec3(0.35, 0.22, 0.12) * smoothstep(-0.2, -0.7, d.y);
    // Bokeh: soft discs of distant lights behind (mostly towards −z).
    vec2 sky = vec2(around * 9.0, d.y * 9.0 / max(sqrt(1.0 - d.y * d.y), 0.2));
    vec2 cell = floor(sky);
    vec2 f = fract(sky) - 0.5;
    float h = fract(sin(dot(cell, vec2(41.3, 289.1))) * 43758.5);
    vec2 at = (vec2(fract(h * 13.7), fract(h * 71.3)) - 0.5) * 0.5;
    float disc = smoothstep(0.2, 0.08, length(f - at)) * step(0.7, h) * smoothstep(0.5, -0.1, d.y) * smoothstep(-0.6, -0.1, d.y);
    vec3 hue = mix(vec3(1.0, 0.6, 0.3), vec3(0.4, 0.7, 1.0), fract(h * 7.1));
    return col + hue * disc * 0.18;
}

// Tone map (Narkowicz's fit of ACES) and convert to display values.
vec3 finish(vec3 col) {
    col = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);
    return pow(col, vec3(1.0 / 2.2));
}

// Value noise, smooth, for swirls in the film.
float hash13(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
}

float noise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = p - i;
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
        mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
