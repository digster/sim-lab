// The scene every glass algorithm shares: a glass object resting on a
// checked floor (y = −1) in a dim studio ringed with strip lights, under one
// warm key light. Each algorithm decides only what happens where a ray meets
// the glass; everything else a ray can see is `scene(ray)`, so a linked
// comparison shows the algorithms' differences and nothing else.
//
// The glass is a signed distance field (`glassSDF`): one tracer serves every
// shape, from outside (`traceGlass`) and from inside (`traceInside`).
// Listed in each manifest as "../shared/scene.glsl"; Sim Lab puts it in
// front of the algorithm's own file. Every algorithm declares the
// parameters used here: `shape`, `tint` and `density`.

const float PI = 3.14159265;
const float FLOOR_Y = -1.0;
// How far to step off a surface before tracing on, so a ray does not find
// the surface it just left.
const float EPS = 2e-3;

struct Ray {
    vec3 origin;
    vec3 dir;
};

// A camera ray through this pixel, from the orbit camera.
Ray cameraRay(vec2 pixel) {
    vec2 ndc = pixel / iResolution.xy * 2.0 - 1.0;
    vec4 far = inverseViewProjection * vec4(ndc, 1.0, 1.0);
    return Ray(cameraPosition, normalize(far.xyz / far.w - cameraPosition));
}

// ---------------------------------------------------------------- the glass

// `shape`, a choice parameter, in the order its options are listed.
const int SPHERE = 0;
const int CUBE = 1;
const int TORUS = 2;
const int PRISM = 3;

vec2 rotate(vec2 v, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
}

// Signed distance to the glass: negative inside. Every shape rests on the
// floor and is turned a little, so its edges catch the light.
float glassSDF(vec3 p) {
    if (shape == SPHERE) {
        return length(p) - 1.0;
    }
    if (shape == CUBE) {
        // A rounded cube (Quilez's sdRoundBox), 1.4 across.
        p.y += 0.3;
        p.xz = rotate(p.xz, 0.6);
        vec3 q = abs(p) - vec3(0.6);
        return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - 0.1;
    }
    if (shape == TORUS) {
        // A ring standing on its edge.
        p.y += 0.05;
        p.xz = rotate(p.xz, 0.5);
        vec2 q = vec2(length(p.xy) - 0.65, p.z);
        return length(q) - 0.3;
    }
    // A triangular prism standing on one end (Quilez's sdTriPrism with its
    // axis turned upright; a bound, exact enough to march). Looking through
    // two of its faces, light bends sideways, across the vertical strip
    // lights, which is what splits them into spectra.
    p.y += 0.2;
    p.xz = rotate(p.xz, 0.3);
    vec3 q = abs(p);
    return max(q.y - 0.8, max(q.x * 0.866025 + p.z * 0.5, -p.z) - 0.45);
}

// The outward normal: the SDF's gradient, from four samples (a tetrahedron).
vec3 glassNormal(vec3 p) {
    const vec2 k = vec2(1.0, -1.0);
    const float h = 5e-4;
    return normalize(k.xyy * glassSDF(p + k.xyy * h) + k.yyx * glassSDF(p + k.yyx * h)
        + k.yxy * glassSDF(p + k.yxy * h) + k.xxx * glassSDF(p + k.xxx * h));
}

// Distance along a ray from outside to the glass's surface, or −1 for a
// miss. Sphere tracing inside a bounding sphere that holds every shape.
float traceGlass(Ray ray) {
    const float R = 1.7;
    float b = dot(ray.origin, ray.dir);
    float c = dot(ray.origin, ray.origin) - R * R;
    float disc = b * b - c;
    if (disc < 0.0) {
        return -1.0;
    }
    float far = -b + sqrt(disc);
    float t = max(-b - sqrt(disc), 0.0);
    for (int i = 0; i < 160 && t < far; i++) {
        float d = glassSDF(ray.origin + ray.dir * t);
        if (d < 1e-4 * max(t, 1.0)) {
            return t;
        }
        t += d;
    }
    return -1.0;
}

// Distance along `dir` from `p`, a point inside the glass, to where the
// ray leaves it: sphere tracing on the negated distance.
float traceInside(vec3 p, vec3 dir) {
    float t = 0.0;
    for (int i = 0; i < 128; i++) {
        float d = -glassSDF(p + dir * t);
        if (d < 2e-4) {
            break;
        }
        t += d;
    }
    return t;
}

// ---------------------------------------------------------------- optics

// The fraction of light reflected where a ray meets a boundary between two
// clear materials (Fresnel's equations, unpolarised): `cosi` is the cosine
// between the ray and the normal on its side, `eta` = n(from) / n(to).
// 1 when nothing can pass: total internal reflection.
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

// What survives `distance` units of travel through the glass (Beer-Lambert):
// `tint` is the colour one unit of glass lets through at density 1.
vec3 absorption(float distance) {
    return pow(pow(tint, vec3(2.2)), vec3(density * distance));
}

// ---------------------------------------------------------------- the studio

vec3 keyDirection() {
    return normalize(vec3(-0.45, 0.8, 0.4));
}

vec3 keyColor() {
    return vec3(3.0, 2.85, 2.6);
}

// The studio far away, in a direction: a dark gradient, a softbox
// overhead, the key light as a small bright disc, and eight strip lights
// standing around the horizon, warm, cool and white in turn. Glass bends
// and splits these sharp, bright shapes, which is what makes it look like
// glass.
vec3 environment(vec3 d) {
    vec3 col = mix(vec3(0.012, 0.013, 0.017), vec3(0.06, 0.065, 0.08), smoothstep(-0.2, 0.8, d.y));
    col += vec3(0.25, 0.26, 0.28) * smoothstep(0.8, 0.93, d.y);
    col += keyColor() * 30.0 * smoothstep(0.9985, 0.9992, dot(d, keyDirection()));
    float around = atan(d.x, -d.z) / (2.0 * PI) * 8.0 + 0.5;
    float strip = floor(around);
    float across = abs(fract(around) - 0.5);
    float band = smoothstep(0.075, 0.06, across) * smoothstep(0.55, 0.45, abs(d.y - 0.18));
    int kind = int(mod(strip, 3.0));
    vec3 light = kind == 0 ? vec3(2.2, 1.25, 0.55) : kind == 1 ? vec3(0.5, 1.2, 2.3) : vec3(1.6);
    return col + light * band;
}

// Soft shadow of the glass on the floor towards the key light (Quilez's
// sphere-traced penumbra): 1 in full light, 0 where the glass blocks it.
float glassShadow(vec3 p) {
    vec3 l = keyDirection();
    float lit = 1.0;
    float t = 0.02;
    for (int i = 0; i < 48 && t < 6.0; i++) {
        float h = glassSDF(p + l * t);
        lit = min(lit, 10.0 * h / t);
        if (lit < 0.001) {
            break;
        }
        t += clamp(h, 0.02, 0.3);
    }
    return clamp(lit, 0.0, 1.0);
}

// The floor: a cream and slate checkerboard, lit by the key light and the
// studio. Glass lets light through, so its shadow is coloured by the tint
// and never black (real glass also focuses light into caustics, which
// this leaves out).
vec3 shadeFloor(vec3 p, float distance) {
    vec2 cell = floor(p.xz * 2.0);
    float check = mod(cell.x + cell.y, 2.0);
    vec3 albedo = mix(vec3(0.07, 0.075, 0.09), vec3(0.62, 0.58, 0.5), check);
    albedo = mix(albedo, vec3(0.34, 0.33, 0.3), smoothstep(8.0, 25.0, distance));
    float shadow = glassShadow(p);
    vec3 through = mix(absorption(1.2) * 0.55, vec3(1.0), shadow);
    vec3 direct = keyColor() * max(keyDirection().y, 0.0) * through;
    vec3 ambient = vec3(0.16, 0.17, 0.2) * mix(0.6, 1.0, shadow);
    return albedo / PI * direct + albedo * ambient;
}

// Everything but the glass, along a ray: the floor if the ray goes down
// to it, else the studio.
vec3 scene(Ray ray) {
    if (ray.dir.y < 0.0) {
        float t = (FLOOR_Y - ray.origin.y) / ray.dir.y;
        if (t > 0.0) {
            vec3 col = shadeFloor(ray.origin + ray.dir * t, t);
            return mix(col, environment(ray.dir), smoothstep(15.0, 40.0, t));
        }
    }
    return environment(ray.dir);
}

// Tone map (Narkowicz's fit of ACES) and convert to display values.
vec3 finish(vec3 col) {
    col *= 0.9;
    col = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);
    return pow(col, vec3(1.0 / 2.2));
}

// ---------------------------------------------------------------- random

// PCG hash (Jarzynski & Olano 2020), for the progressive algorithms.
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
