// The scene and the Monte Carlo toolkit the three renderers share.
//
// A Cornell box: floor, ceiling and back wall white, left wall red, right
// wall green, open at the front; a square light in the ceiling; a matte
// white sphere and a mirror sphere. Units: the box spans x −1..1, y 0..2,
// z −1..1.
//
// Each algorithm's sample.frag is a buffer pass that traces one new path
// per pixel per step and adds it to the buffer `accum` (rgb: the sum of
// radiance, a: the number of samples). shared/display.frag divides and
// shows it. Listed in each manifest as "../shared/cornell.glsl"; Sim Lab
// puts it in front of both passes.

const float PI = 3.14159265;
const float EPS = 1e-4;

// Materials.
const int MAT_NONE = 0;
const int MAT_DIFFUSE = 1;
const int MAT_MIRROR = 2;
const int MAT_LIGHT = 3;

struct Ray {
    vec3 origin;
    vec3 dir;
};

struct Hit {
    float t;
    vec3 p;
    vec3 n;       // facing the ray
    int material;
    vec3 albedo;
};

// ---------------------------------------------------------------- random

// PCG hash (Jarzynski & Olano 2020): a good 32-bit integer hash.
uint pcg(uint v) {
    uint state = v * 747796405u + 2891336453u;
    uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
    return (word >> 22u) ^ word;
}

// A random number in [0, 1), advancing the seed.
float random(inout uint seed) {
    seed = pcg(seed);
    return float(seed) / 4294967296.0;
}

// A seed different for every pixel and every step, so samples never repeat.
uint seedFor(vec2 pixel, int step) {
    return pcg(uint(pixel.x) + pcg(uint(pixel.y) + pcg(uint(step) * 9781u + 1u)));
}

// ---------------------------------------------------------------- scene

// The light: a square of side lightSize centred in the ceiling, emitting
// downwards. Its total power stays the same whatever its size, so a small
// light is brighter per unit area.
float lightHalf() {
    return 0.5 * lightSize;
}

vec3 lightRadiance() {
    float area = lightSize * lightSize;
    return vec3(1.0, 0.82, 0.58) * 9.0 / area;
}

const vec3 WHITE = vec3(0.75, 0.74, 0.72);
const vec3 RED = vec3(0.72, 0.10, 0.08);
const vec3 GREEN = vec3(0.12, 0.55, 0.14);

const vec4 MATTE_SPHERE = vec4(-0.42, 0.38, -0.35, 0.38);  // centre, radius
const vec4 MIRROR_SPHERE = vec4(0.45, 0.35, 0.3, 0.35);

void tryPlane(Ray ray, inout Hit hit, int axis, float offset, vec3 normal, vec2 lo, vec2 hi, int material, vec3 albedo) {
    float denom = ray.dir[axis];
    if (abs(denom) < 1e-8) {
        return;
    }
    float t = (offset - ray.origin[axis]) / denom;
    if (t < EPS || t >= hit.t) {
        return;
    }
    vec3 p = ray.origin + ray.dir * t;
    // The two other coordinates, in order.
    vec2 q = axis == 0 ? p.yz : axis == 1 ? p.xz : p.xy;
    if (any(lessThan(q, lo)) || any(greaterThan(q, hi))) {
        return;
    }
    hit.t = t;
    hit.p = p;
    hit.n = dot(normal, ray.dir) < 0.0 ? normal : -normal;
    hit.material = material;
    hit.albedo = albedo;
}

void trySphere(Ray ray, inout Hit hit, vec4 sphere, int material, vec3 albedo) {
    vec3 oc = ray.origin - sphere.xyz;
    float b = dot(oc, ray.dir);
    float c = dot(oc, oc) - sphere.w * sphere.w;
    float disc = b * b - c;
    if (disc < 0.0) {
        return;
    }
    float t = -b - sqrt(disc);
    if (t < EPS) {
        t = -b + sqrt(disc);
    }
    if (t < EPS || t >= hit.t) {
        return;
    }
    hit.t = t;
    hit.p = ray.origin + ray.dir * t;
    vec3 n = (hit.p - sphere.xyz) / sphere.w;
    hit.n = dot(n, ray.dir) < 0.0 ? n : -n;
    hit.material = material;
    hit.albedo = albedo;
}

// The nearest surface along a ray.
Hit intersect(Ray ray) {
    Hit hit = Hit(1e20, vec3(0.0), vec3(0.0), MAT_NONE, vec3(0.0));
    float h = lightHalf();
    tryPlane(ray, hit, 1, 1.999, vec3(0.0, -1.0, 0.0), vec2(-h), vec2(h), MAT_LIGHT, vec3(0.0));
    tryPlane(ray, hit, 1, 0.0, vec3(0.0, 1.0, 0.0), vec2(-1.0), vec2(1.0), MAT_DIFFUSE, WHITE);
    tryPlane(ray, hit, 1, 2.0, vec3(0.0, -1.0, 0.0), vec2(-1.0), vec2(1.0), MAT_DIFFUSE, WHITE);
    tryPlane(ray, hit, 2, -1.0, vec3(0.0, 0.0, 1.0), vec2(-1.0, 0.0), vec2(1.0, 2.0), MAT_DIFFUSE, WHITE);
    tryPlane(ray, hit, 0, -1.0, vec3(1.0, 0.0, 0.0), vec2(0.0, -1.0), vec2(2.0, 1.0), MAT_DIFFUSE, RED);
    tryPlane(ray, hit, 0, 1.0, vec3(-1.0, 0.0, 0.0), vec2(0.0, -1.0), vec2(2.0, 1.0), MAT_DIFFUSE, GREEN);
    trySphere(ray, hit, MATTE_SPHERE, MAT_DIFFUSE, WHITE);
    trySphere(ray, hit, MIRROR_SPHERE, MAT_MIRROR, vec3(0.92));
    return hit;
}

// Whether the segment from p to q is unblocked (for shadow rays).
bool visible(vec3 p, vec3 q) {
    vec3 d = q - p;
    float dist = length(d);
    Hit hit = intersect(Ray(p, d / dist));
    return hit.t > dist - 2.0 * EPS;
}

// ---------------------------------------------------------------- sampling

// A camera ray through a point of the pixel (jittered: anti-aliasing for
// free as samples add up).
Ray cameraRay(vec2 pixel) {
    vec2 ndc = pixel / iResolution.xy * 2.0 - 1.0;
    vec4 far = inverseViewProjection * vec4(ndc, 1.0, 1.0);
    return Ray(cameraPosition, normalize(far.xyz / far.w - cameraPosition));
}

// An orthonormal basis around n (Duff et al. 2017).
void basis(vec3 n, out vec3 t, out vec3 b) {
    float s = n.z >= 0.0 ? 1.0 : -1.0;
    float a = -1.0 / (s + n.z);
    float c = n.x * n.y * a;
    t = vec3(1.0 + s * n.x * n.x * a, s * c, -s * n.x);
    b = vec3(c, s + n.y * n.y * a, -n.y);
}

// A direction around n with density cos θ / π (the ideal importance
// sampling for a matte surface).
vec3 sampleCosine(vec3 n, inout uint seed) {
    float u = random(seed);
    float v = random(seed);
    float r = sqrt(u);
    float phi = 2.0 * PI * v;
    vec3 t;
    vec3 b;
    basis(n, t, b);
    return normalize(t * r * cos(phi) + b * r * sin(phi) + n * sqrt(max(1.0 - u, 0.0)));
}

// A uniformly random point on the light.
vec3 sampleLightPoint(inout uint seed) {
    float h = lightHalf();
    return vec3((random(seed) * 2.0 - 1.0) * h, 1.999, (random(seed) * 2.0 - 1.0) * h);
}

// The density, per unit solid angle seen from p, of picking light point q
// by sampleLightPoint: distance² / (cos θ_light · area).
float lightPdf(vec3 p, vec3 q) {
    vec3 d = q - p;
    float dist2 = dot(d, d);
    float cosLight = abs(d.y) / sqrt(dist2);
    return dist2 / max(cosLight * lightSize * lightSize, 1e-8);
}

// Guards the running sum against a stray NaN or infinity, which would
// otherwise stay in the buffer for good.
vec3 sane(vec3 c) {
    return any(isnan(c)) || any(isinf(c)) ? vec3(0.0) : c;
}
