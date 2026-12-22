// What all of these share: rays from the camera, colours from wavelengths,
// chance, and the room that shines on things.

const float PI = 3.14159265;

struct Ray {
    vec3 from;
    vec3 dir;
};
Ray cameraRay(vec2 pixel) {
    vec4 far = inverseViewProjection * vec4(pixel / iResolution.xy * 2.0 - 1.0, 1.0, 1.0);
    return Ray(cameraPosition, normalize(far.xyz / far.w - cameraPosition));
}

// ---------------------------------------------------------------- colour

float lobe(float x, float at, float below, float above) {
    float t = (x - at) / (x < at ? below : above);
    return exp(-0.5 * t * t);
}
/** What the eye makes of light of one wavelength (nm): Wyman, Sloan and Shirley's fit (2013), as linear red, green and blue. */
vec3 colourOf(float l) {
    float x = 1.056 * lobe(l, 599.8, 37.9, 31.0) + 0.362 * lobe(l, 442.0, 16.0, 26.7) - 0.065 * lobe(l, 501.1, 20.4, 26.2);
    float y = 0.821 * lobe(l, 568.8, 46.9, 40.5) + 0.286 * lobe(l, 530.9, 16.3, 31.1);
    float z = 1.217 * lobe(l, 437.0, 11.8, 36.0) + 0.681 * lobe(l, 459.0, 26.0, 13.8);
    return vec3(3.2406 * x - 1.5372 * y - 0.4986 * z, -0.9689 * x + 1.8758 * y + 0.0415 * z, 0.0557 * x - 0.2040 * y + 1.0570 * z);
}
/** Pure colours lie outside what a screen can show: pale them as little as it takes. */
vec3 shown(vec3 c) {
    float low = min(c.x, min(c.y, c.z));
    return low < 0.0 ? max(c - low * 0.9, 0.0) : c;
}
vec3 finish(vec3 c) {
    // Bright light is rounded off, hue kept as far as it goes; then the screen's curve.
    c = max(c, 0.0);
    float m = max(c.x, max(c.y, c.z));
    c *= m > 0.6 ? (0.6 + 0.4 * (1.0 - exp(-(m - 0.6) / 0.4))) / m : 1.0;
    return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

// ---------------------------------------------------------------- chance

uint scramble(uvec2 v) {
    v = v * 1664525u + 1013904223u;
    v.x += v.y * 1664525u;
    v.y += v.x * 1664525u;
    v ^= v >> 16u;
    v.x += v.y * 1664525u;
    return v.x ^ (v.x >> 16u);
}
float chance(ivec2 p) {
    return float(scramble(uvec2(p + 32768)) & 0xffffffu) / 16777216.0;
}
float smoothNoise(vec2 p) {
    ivec2 i = ivec2(floor(p));
    vec2 f = p - vec2(i);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(chance(i), chance(i + ivec2(1, 0)), f.x), mix(chance(i + ivec2(0, 1)), chance(i + ivec2(1, 1)), f.x), f.y);
}
