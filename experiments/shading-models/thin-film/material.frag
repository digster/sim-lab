// Thin-film iridescence: wave optics on a surface.
//
// A film of index n2 and thickness d sits between the outside (n1 = 1) and
// a substrate (n3). Light reflects off the film's top and, after crossing
// it, off its bottom. The two waves meet again with a phase difference
//
//   δ = (2π / λ) · 2 · n2 · d · cos θ2
//
// so some wavelengths add up and others cancel. Summing every round trip
// (the Airy formula) gives the reflectance R(λ) per polarisation. That is
// done for 16 wavelengths across the visible range, weighted by the CIE
// colour matching functions into XYZ, then converted to RGB: the film's
// coloured reflectance replaces Fresnel in a GGX specular. The scene is in
// ../shared/scene.glsl. See README.md.

const int WAVELENGTHS = 16;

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

// Smooth 3D value noise, for the film's swirling thickness.
float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
        mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
        f.z);
}

// Film thickness at a point of the ball: thinner at the top, where the
// liquid drains away, with swirls that drift over time.
float filmThickness(vec3 p) {
    float t = iTime * flow;
    vec3 q = p * 1.7 + vec3(0.0, -t * 0.6, t * 0.25);
    float swirl = noise(q + 1.5 * noise(q * 1.3 + t)) * 0.65 + noise(q * 3.1) * 0.35;
    float drain = mix(1.25, 0.55, p.y * 0.5 + 0.5);
    return thickness * drain * (1.0 + variation * (swirl - 0.5) * 1.6);
}

float distributionGGX(float ndh, float alpha) {
    float a2 = alpha * alpha;
    float d = ndh * ndh * (a2 - 1.0) + 1.0;
    return a2 / (PI * d * d);
}

float visibilitySmithGGX(float ndv, float ndl, float alpha) {
    float a2 = alpha * alpha;
    float gv = ndl * sqrt(ndv * ndv * (1.0 - a2) + a2);
    float gl = ndv * sqrt(ndl * ndl * (1.0 - a2) + a2);
    return 0.5 / max(gv + gl, 1e-5);
}

vec3 shadeBall(vec3 p, vec3 n, vec3 v) {
    float n3 = substrate == 0 ? 1.0 : substrate == 1 ? 1.33 : 1.52;
    // What lies under the film: the dark inside of a bubble, deep water, or
    // black glass.
    vec3 under = substrate == 1 ? vec3(0.004, 0.012, 0.018) : vec3(0.004);
    float d = filmThickness(p);

    vec3 l = lightDirection();
    vec3 h = normalize(l + v);
    float ndl = max(dot(n, l), 0.0);
    float ndv = max(dot(n, v), 1e-4);
    float alpha = roughness * roughness;

    // Direct light: GGX, with the film's reflectance in place of Fresnel
    // (evaluated at the angle between the light and the microfacet).
    vec3 fLight = filmColour(d, filmIndex, n3, max(dot(v, h), 0.0));
    vec3 direct = distributionGGX(max(dot(n, h), 0.0), alpha) * visibilitySmithGGX(ndv, ndl, alpha) * fLight * lightColor() * ndl;
    // The studio's reflection, coloured by the film at the viewing angle.
    vec3 fView = filmColour(d, filmIndex, n3, ndv);
    vec3 env = environment(reflect(-v, n), roughness) * fView;
    // Whatever is not reflected shows what is underneath.
    vec3 body = under * environmentDiffuse(n) * (1.0 - fView);
    return direct + env + body;
}

void main() {
    Ray ray = cameraRay(fragCoord);
    Hit hit = traceScene(ray);
    vec3 col = hit.object == BALL ? shadeBall(hit.p, hit.n, -ray.dir) : shadeBackground(hit, ray);
    fragColor = vec4(finish(col), 1.0);
}
