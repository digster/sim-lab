// The scene every jelly algorithm shares: a jelly on a white plate on a dark
// wooden table, lit from behind by a warm key light (backlighting is where
// translucency shows) and softly from a window behind and above. Each
// algorithm decides only how light behaves where a ray meets the jelly;
// everything else a ray can see is `scene(ray)`.
//
// The jelly is a signed distance field (`jellySDF`), sheared by a spring
// kept in the 2×1 buffer `wobble` (see wobble.frag): poke it and it
// jiggles. Every algorithm declares the parameters used here: `shape`,
// `color`, `cloudiness` and `density`.

const float PI = 3.14159265;
const float PLATE_Y = -1.0;
const float EPS = 2e-3;
// Gelatin is mostly water.
const float IOR = 1.35;

struct Ray {
    vec3 origin;
    vec3 dir;
};

Ray cameraRay(vec2 pixel) {
    vec2 ndc = pixel / iResolution.xy * 2.0 - 1.0;
    vec4 far = inverseViewProjection * vec4(ndc, 1.0, 1.0);
    return Ray(cameraPosition, normalize(far.xyz / far.w - cameraPosition));
}

// ---------------------------------------------------------------- the jelly

// `shape`, in the order its options are listed.
const int MOULD = 0;
const int CUBE = 1;
const int DOME = 2;

// The spring's displacement of the jelly's top, in world units (x, z).
vec2 wobbleOffset() {
    return texelFetch(wobble, ivec2(0, 0), 0).xy;
}

float smoothMax(float a, float b, float k) {
    float h = clamp(0.5 - 0.5 * (b - a) / k, 0.0, 1.0);
    return mix(b, a, h) + k * h * (1.0 - h);
}

// The undeformed shapes, resting on the plate.
float restingSDF(vec3 p) {
    if (shape == MOULD) {
        // A fluted jelly mould: tapering, with nine rounded ribs, and a
        // softened top edge. The ribs bend the distance field, so it is
        // scaled down to stay a safe bound for sphere tracing.
        float h = clamp((p.y - PLATE_Y) / 1.35, 0.0, 1.0);
        float angle = atan(p.z, p.x);
        float r = mix(1.0, 0.72, h) + 0.07 * cos(angle * 9.0) * (1.0 - 0.3 * h);
        float side = (length(p.xz) - r) * 0.8;
        float top = p.y - (PLATE_Y + 1.35);
        return max(smoothMax(side, top, 0.2), PLATE_Y - p.y);
    }
    if (shape == CUBE) {
        vec3 q = abs(p - vec3(0.0, PLATE_Y + 0.7, 0.0)) - vec3(0.55);
        return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - 0.15;
    }
    // A half sphere, flat side down.
    return max(length(p - vec3(0.0, PLATE_Y, 0.0)) - 1.1, PLATE_Y - p.y);
}

// The jelly now: the resting shape sheared by the spring, more towards the
// top, with the base stuck to the plate. Shearing stretches distances a
// little, so the result is scaled to stay a bound.
float jellySDF(vec3 p) {
    float rise = clamp((p.y - PLATE_Y) / 1.4, 0.0, 1.0);
    p.xz -= wobbleOffset() * rise * rise;
    return restingSDF(p) * 0.85;
}

vec3 jellyNormal(vec3 p) {
    const vec2 k = vec2(1.0, -1.0);
    const float h = 5e-4;
    return normalize(k.xyy * jellySDF(p + k.xyy * h) + k.yyx * jellySDF(p + k.yyx * h)
        + k.yxy * jellySDF(p + k.yxy * h) + k.xxx * jellySDF(p + k.xxx * h));
}

// Distance along a ray from outside to the jelly, or −1.
float traceJelly(Ray ray) {
    const float R = 1.9;
    vec3 o = ray.origin - vec3(0.0, PLATE_Y + 0.6, 0.0);
    float b = dot(o, ray.dir);
    float c = dot(o, o) - R * R;
    float disc = b * b - c;
    if (disc < 0.0) {
        return -1.0;
    }
    float far = -b + sqrt(disc);
    float t = max(-b - sqrt(disc), 0.0);
    for (int i = 0; i < 160 && t < far; i++) {
        float d = jellySDF(ray.origin + ray.dir * t);
        if (d < 1e-4 * max(t, 1.0)) {
            return t;
        }
        t += d;
    }
    return -1.0;
}

// Distance from `p`, inside the jelly, to where a ray along `dir` leaves.
float traceInside(vec3 p, vec3 dir) {
    float t = 0.0;
    for (int i = 0; i < 96; i++) {
        float d = -jellySDF(p + dir * t);
        if (d < 2e-4) {
            break;
        }
        t += max(d, 1e-3);
    }
    return t;
}

// ---------------------------------------------------------------- the medium

// Linear colour of the jelly as you would see it through a thin slice.
vec3 jellyColor() {
    return pow(color, vec3(2.2));
}

// How much light the jelly absorbs and scatters per unit of distance, per
// colour channel. Absorption comes from the colour: a channel the colour
// lacks is absorbed fast (`density` scales it). Scattering, from
// `cloudiness`, is grey: milk and wax scatter every colour alike.
vec3 sigmaA() {
    return -log(max(jellyColor(), vec3(1e-3))) * density;
}

vec3 sigmaS() {
    return vec3(cloudiness * cloudiness * 12.0);
}

// The Henyey-Greenstein phase function: how scattered light is spread
// around its old direction; g > 0 keeps it mostly going forward.
float phaseHG(float cosTheta, float g) {
    float g2 = g * g;
    return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * cosTheta, 1e-6), 1.5));
}

float fresnel(float cosi, float eta) {
    float sint2 = eta * eta * (1.0 - cosi * cosi);
    if (sint2 >= 1.0) {
        return 1.0;
    }
    float cost = sqrt(1.0 - sint2);
    float rs = (eta * cosi - cost) / (eta * cosi + cost);
    float rp = (cosi - eta * cost) / (cosi + eta * cost);
    return 0.5 * (rs * rs + rp * rp);
}

// ---------------------------------------------------------------- the room

// The key light: low behind the jelly and a little to the right, so the
// camera looks towards it through the jelly (backlighting).
vec3 keyDirection() {
    return normalize(vec3(0.3, 0.32, -0.9));
}

vec3 keyColor() {
    return vec3(3.2, 2.7, 2.1);
}

// The room far away: a dark warm gradient, a tall window behind (a broad,
// soft light jelly glows against) and, with `key`, the key light as a small
// bright disc for reflections.
vec3 environment(vec3 d, bool key) {
    vec3 col = mix(vec3(0.02, 0.017, 0.015), vec3(0.09, 0.08, 0.075), smoothstep(-0.2, 0.8, d.y));
    float around = atan(d.x, -d.z);
    float window = smoothstep(0.75, 0.6, abs(around)) * smoothstep(-0.05, 0.1, d.y) * smoothstep(0.75, 0.55, d.y);
    col += vec3(0.45, 0.5, 0.58) * window;
    if (key) {
        col += keyColor() * 30.0 * smoothstep(0.9985, 0.9992, dot(d, keyDirection()));
    }
    return col;
}

// Light from the whole room arriving at a surface facing `n`, diffusely.
vec3 ambient(vec3 n) {
    return mix(vec3(0.05, 0.045, 0.04), vec3(0.2, 0.2, 0.22), n.y * 0.5 + 0.5)
        + vec3(0.25, 0.27, 0.32) * max(-n.z, 0.0) * 0.5;
}

// Soft shadow of the jelly towards the key light: 1 in full light.
float jellyShadow(vec3 p) {
    vec3 l = keyDirection();
    float lit = 1.0;
    float t = 0.02;
    for (int i = 0; i < 40 && t < 5.0; i++) {
        float h = jellySDF(p + l * t);
        lit = min(lit, 8.0 * h / t);
        if (lit < 0.001) {
            break;
        }
        t += clamp(h, 0.03, 0.3);
    }
    return clamp(lit, 0.0, 1.0);
}

// The table: dark walnut with a faint grain, and a white plate under the
// jelly. Jelly lets some light through, coloured, so its shadow glows with
// its colour; cloudy jelly lets less through.
vec3 shadeTable(vec3 p, float distance) {
    float r = length(p.xz);
    // Planks running left to right, each a slightly different tone, with
    // a fine wavy grain.
    float plank = floor(p.z * 1.6);
    float tone = fract(sin(plank * 12.9898) * 43758.5453);
    // (The grain fades out with distance before it would alias.)
    float grain = 0.5 + 0.5 * sin(p.z * 40.0 + 4.0 * sin(p.x * 1.7 + plank * 3.1));
    grain = mix(grain, 0.5, smoothstep(3.0, 9.0, distance));
    vec3 albedo = mix(vec3(0.075, 0.045, 0.028), vec3(0.11, 0.065, 0.04), 0.6 * tone + 0.4 * grain);
    albedo *= 1.0 - 0.35 * smoothstep(0.94, 1.0, fract(p.z * 1.6));
    float plate = smoothstep(1.62, 1.6, r);
    float rim = smoothstep(1.35, 1.55, r) * plate;
    albedo = mix(albedo, vec3(0.78, 0.77, 0.74) * (1.0 - 0.25 * rim), plate);
    float shadow = jellyShadow(p);
    vec3 through = jellyColor() * mix(0.7, 0.15, cloudiness);
    vec3 direct = keyColor() * max(keyDirection().y, 0.0) * mix(through, vec3(1.0), shadow);
    vec3 col = albedo / PI * direct + albedo * ambient(vec3(0.0, 1.0, 0.0)) * 1.3 * mix(0.7, 1.0, shadow);
    return mix(col, environment(normalize(p - cameraPosition), false), smoothstep(10.0, 30.0, distance));
}

// Everything but the jelly along a ray; `key` includes the key light's
// disc (paths that have already counted the key light directly leave it
// out, so it is not counted twice).
vec3 sceneWith(Ray ray, bool key) {
    if (ray.dir.y < 0.0) {
        float t = (PLATE_Y - ray.origin.y) / ray.dir.y;
        if (t > 0.0) {
            return shadeTable(ray.origin + ray.dir * t, t);
        }
    }
    return environment(ray.dir, key);
}

vec3 scene(Ray ray) {
    return sceneWith(ray, true);
}

vec3 finish(vec3 col) {
    col *= 0.95;
    col = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);
    return pow(col, vec3(1.0 / 2.2));
}

// ---------------------------------------------------------------- random

uint pcg(uint v) {
    uint state = v * 747796405u + 2891336453u;
    uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
    return (word >> 22u) ^ word;
}

float random(inout uint seed) {
    seed = pcg(seed);
    return float(seed) / 4294967296.0;
}

uint seedFor(vec2 pixel, int step) {
    return pcg(uint(pixel.x) + pcg(uint(pixel.y) + pcg(uint(step) * 9781u + 1u)));
}

// An orthonormal frame around `n`, for sampling directions.
mat3 frameAround(vec3 n) {
    vec3 a = abs(n.x) > 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 t = normalize(cross(a, n));
    return mat3(t, cross(n, t), n);
}
