// What the terrain algorithms drawn in 3D share: noise to build a mountain
// range, how land is coloured by height and slope, the sun, the sky and the
// haze. The ground is a 20-unit square (the grid mesh's size); heights are
// in the same units.

const float PI = 3.14159265;
const float SIZE = 20.0;
// The highest point of the starting range (startingHeight), for colouring.
const float PEAK = 3.1;

struct Ray {
    vec3 origin;
    vec3 dir;
};

// The camera ray through a pixel (bottom-left origin, in iResolution's units:
// in a buffer pass, iMouse.xy is in the same units).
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

vec2 hash22(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.xx + q.yz) * q.zy);
}

// Value noise: random heights at the grid points, smoothly interpolated.
float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = p - i;
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y) * 2.0 - 1.0;
}

// Gradient noise (Perlin's idea): random slopes at the grid points, so no
// grid point is a peak or a pit and the result looks less blobby.
float gradientNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = p - i;
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec2 ga = hash22(i) * 2.0 - 1.0;
    vec2 gb = hash22(i + vec2(1, 0)) * 2.0 - 1.0;
    vec2 gc = hash22(i + vec2(0, 1)) * 2.0 - 1.0;
    vec2 gd = hash22(i + vec2(1, 1)) * 2.0 - 1.0;
    return 1.4 * mix(mix(dot(ga, f), dot(gb, f - vec2(1, 0)), u.x), mix(dot(gc, f - vec2(0, 1)), dot(gd, f - vec2(1, 1)), u.x), u.y);
}

// The mountain range erosion starts from: five octaves of gradient-noise
// fBm on a broad dome, so the land drains outwards. Each octave has 0.4 of
// the last one's amplitude at about twice its frequency, so the big shapes
// hold most of the slope (at 0.5, every octave would add as much slope as
// the first, and the finest bumps would dominate the shading); erosion adds
// the fine detail. The finest octave repeats every 3 cells of a 256×256
// grid. Heights 0..3.1, median slope 29° (measured over 256×256 cells).
float startingHeight(vec2 uv) {
    vec2 p = uv * 5.0;
    float h = 0.0;
    float amp = 1.0;
    for (int i = 0; i < 5; i++) {
        h += amp * gradientNoise(p);
        p = p * 2.03 + vec2(13.1, 7.7);
        amp *= 0.4;
    }
    float dome = 1.0 - 1.6 * dot(uv - 0.5, uv - 0.5);
    return max(2.2 * dome + 1.6 * h, 0.0);
}

vec3 sunDirection() {
    return normalize(vec3(-0.6, 0.45, 0.35));
}

vec3 skyColor(vec3 d) {
    return mix(vec3(0.3, 0.4, 0.56), vec3(0.1, 0.22, 0.48), smoothstep(-0.2, 0.6, d.y));
}

// Colour of land with a surface normal, by its height as a fraction of the
// range's peak (`level`, 0..1): grass low and flat, dirt higher, bare rock
// on steep slopes, snow high where it can lie. `wet` (0..1) darkens it.
vec3 landColor(float level, vec3 n, float wet) {
    float slope = 1.0 - n.y;
    vec3 grass = vec3(0.16, 0.24, 0.08);
    vec3 dirt = vec3(0.34, 0.27, 0.18);
    vec3 rock = vec3(0.3, 0.28, 0.27);
    vec3 snow = vec3(0.85, 0.88, 0.92);
    vec3 col = mix(grass, dirt, smoothstep(0.25, 0.5, level) * 0.7 + smoothstep(0.08, 0.16, slope) * 0.3);
    col = mix(col, rock, smoothstep(0.2, 0.35, slope));
    col = mix(col, snow, smoothstep(0.68, 0.8, level) * smoothstep(0.4, 0.2, slope));
    return col * (1.0 - 0.45 * wet);
}

// Light on land: the sun (Lambert) and the sky above (brighter on surfaces
// facing up).
vec3 lightLand(vec3 albedo, vec3 n) {
    vec3 sun = vec3(1.0, 0.92, 0.8) * max(dot(n, sunDirection()), 0.0);
    vec3 sky = vec3(0.12, 0.16, 0.24) * (0.5 + 0.5 * n.y);
    return albedo * (sun + sky);
}

// Distance haze towards the sky's colour.
vec3 haze(vec3 col, vec3 dir, float distance) {
    return mix(col, skyColor(dir), 1.0 - exp(-distance * 0.008));
}

vec3 finish(vec3 col) {
    col = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);
    return pow(col, vec3(1.0 / 2.2));
}
