// What every surface-detail algorithm shares: a square slab of bricks,
// cobblestones or rippled sand, its height field, its colours and its
// lighting. Each algorithm decides how much of the height field's shape it
// actually draws. Every algorithm declares `pattern`, `depth` and
// `sunHeight`.
//
// The slab's top is the plane y = 0, 4 units square. Its relief goes down
// from there: a point of the pattern with height h (0..1) lies at
// y = −depth · (1 − h), so the plane is the top of the highest bumps. That
// plane is the polygon a game would draw; the bumps are what the tricks
// try to suggest on it.

const float PI = 3.14159265;
const float HALF = 2.0;      // half the slab's side
const float SCALE = 1.5;     // pattern units per world unit
const float GROUND = -0.6;   // the floor the slab sits on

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

vec2 hash22(vec2 p) {
    float n = hash12(p);
    return vec2(n, hash12(p + n * 19.19));
}

float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = p - i;
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y);
}

float fbm(vec2 p) {
    return 0.5 * noise(p) + 0.25 * noise(p * 2.03) + 0.125 * noise(p * 4.01);
}

// `pattern`, in the order its options are listed.
const int BRICKS = 0;
const int COBBLES = 1;
const int SAND = 2;

// Bricks in running bond: which brick (id) and how far inside it (0 at the
// mortar line, growing inwards).
float brickEdge(vec2 uv, out vec2 id) {
    vec2 size = vec2(1.0, 0.45);
    vec2 q = uv / size;
    q.x += 0.5 * mod(floor(q.y), 2.0);
    id = floor(q);
    vec2 f = (fract(q) - 0.5) * size;
    vec2 edge = 0.5 * size - abs(f);
    return min(edge.x, edge.y);
}

// Cobbles: a Voronoi pattern; distance to the nearest border and the cell.
float cobbleCell(vec2 uv, out vec2 id) {
    vec2 g = floor(uv * 2.2);
    float f1 = 1e9;
    float f2 = 1e9;
    id = g;
    for (int y = -1; y <= 1; y++) {
        for (int x = -1; x <= 1; x++) {
            vec2 cell = g + vec2(x, y);
            vec2 centre = cell + 0.15 + 0.7 * hash22(cell);
            float d = length(uv * 2.2 - centre);
            if (d < f1) {
                f2 = f1;
                f1 = d;
                id = cell;
            } else if (d < f2) {
                f2 = d;
            }
        }
    }
    return (f2 - f1) / 2.2;
}

// The height of the pattern at `uv`, from 0 (lowest) to 1 (the top plane).
float heightAt(vec2 uv) {
    if (pattern == BRICKS) {
        vec2 id;
        float edge = brickEdge(uv, id);
        float face = 0.9 + 0.08 * fbm(uv * 9.0 + id * 3.1);
        float bevel = smoothstep(0.02, 0.07, edge);
        return mix(0.25 + 0.1 * fbm(uv * 20.0), face, bevel);
    }
    if (pattern == COBBLES) {
        vec2 id;
        float edge = cobbleCell(uv, id);
        float dome = sqrt(smoothstep(0.0, 0.22, edge));
        return 0.15 + 0.8 * dome * (0.85 + 0.15 * hash12(id)) + 0.05 * fbm(uv * 12.0);
    }
    // Wind ripples: a gentle windward slope, a steep lee face, wandering.
    float w = uv.x * 3.0 + 1.2 * fbm(uv * vec2(0.6, 1.3));
    float s = fract(w);
    float ripple = s < 0.75 ? s / 0.75 : (1.0 - s) / 0.25;
    return 0.1 + 0.8 * smoothstep(0.0, 1.0, ripple) + 0.08 * fbm(uv * 14.0);
}

vec3 albedoAt(vec2 uv) {
    if (pattern == BRICKS) {
        vec2 id;
        float edge = brickEdge(uv, id);
        vec3 brick = mix(vec3(0.42, 0.16, 0.1), vec3(0.55, 0.26, 0.15), hash12(id)) * (0.85 + 0.3 * fbm(uv * 14.0));
        return mix(vec3(0.5, 0.48, 0.44), brick, smoothstep(0.02, 0.04, edge));
    }
    if (pattern == COBBLES) {
        vec2 id;
        float edge = cobbleCell(uv, id);
        vec3 stone = mix(vec3(0.3, 0.3, 0.32), vec3(0.5, 0.47, 0.42), hash12(id)) * (0.85 + 0.3 * fbm(uv * 10.0));
        return mix(vec3(0.16, 0.15, 0.13), stone, smoothstep(0.0, 0.05, edge));
    }
    return vec3(0.72, 0.6, 0.42) * (0.9 + 0.2 * fbm(uv * 30.0));
}

// The height field's normal in world space, from central differences.
vec3 heightNormal(vec2 uv) {
    float e = 0.004;
    float dx = (heightAt(uv + vec2(e, 0.0)) - heightAt(uv - vec2(e, 0.0))) / (2.0 * e);
    float dz = (heightAt(uv + vec2(0.0, e)) - heightAt(uv - vec2(0.0, e))) / (2.0 * e);
    // d(height in world units) / d(world position) = depth · dh/duv · SCALE.
    return normalize(vec3(-dx * depth * SCALE, 1.0, -dz * depth * SCALE));
}

// ---------------------------------------------------------------- light

vec3 sunDirection() {
    float e = radians(sunHeight);
    return normalize(vec3(cos(e) * 0.8, sin(e), cos(e) * -0.6));
}

const vec3 SUN = vec3(3.0, 2.8, 2.5);

vec3 sky(vec3 d) {
    return mix(vec3(0.05, 0.06, 0.08), vec3(0.25, 0.32, 0.45), smoothstep(-0.1, 0.6, d.y));
}

// Diffuse lighting: the sun, if not in shadow (1 lit, 0 shadowed), plus
// light from the sky.
vec3 shade(vec3 albedo, vec3 n, float shadow) {
    vec3 col = albedo / PI * SUN * max(dot(n, sunDirection()), 0.0) * shadow;
    col += albedo * mix(vec3(0.06, 0.06, 0.07), vec3(0.18, 0.21, 0.27), n.y * 0.5 + 0.5);
    return col;
}

// The floor around the slab, and the sky beyond.
vec3 background(Ray ray) {
    if (ray.dir.y < 0.0) {
        float t = (GROUND - ray.origin.y) / ray.dir.y;
        vec3 p = ray.origin + ray.dir * t;
        vec3 col = shade(vec3(0.12), vec3(0.0, 1.0, 0.0), 1.0);
        return mix(col, sky(ray.dir), smoothstep(12.0, 40.0, t));
    }
    return sky(ray.dir);
}

// Where a ray meets the slab's top plane inside the slab, or −1.
float topPlane(Ray ray) {
    if (ray.dir.y >= 0.0) {
        return -1.0;
    }
    float t = -ray.origin.y / ray.dir.y;
    vec3 p = ray.origin + ray.dir * t;
    return t > 0.0 && max(abs(p.x), abs(p.z)) <= HALF ? t : -1.0;
}

// The slab's sides: a plain block below the top plane, down to the floor
// (the tricks have nothing else to draw there).
float sides(Ray ray, out vec3 n) {
    vec3 lo = vec3(-HALF, GROUND, -HALF);
    vec3 hi = vec3(HALF, 0.0, HALF);
    vec3 inv = 1.0 / ray.dir;
    vec3 t0 = (lo - ray.origin) * inv;
    vec3 t1 = (hi - ray.origin) * inv;
    vec3 tmin = min(t0, t1);
    vec3 tmax = max(t0, t1);
    float near = max(max(tmin.x, tmin.y), tmin.z);
    float far = min(min(tmax.x, tmax.y), tmax.z);
    if (near > far || far < 0.0) {
        return -1.0;
    }
    n = near == tmin.x ? vec3(-sign(ray.dir.x), 0.0, 0.0) : (near == tmin.z ? vec3(0.0, 0.0, -sign(ray.dir.z)) : vec3(0.0, 1.0, 0.0));
    return near;
}

// What a ray that misses the top plane sees: the slab's plain sides, or
// the floor and sky.
vec3 besideTop(Ray ray) {
    vec3 n;
    float t = sides(ray, n);
    if (t > 0.0 && n.y == 0.0) {
        vec3 side = pattern == SAND ? vec3(0.55, 0.45, 0.32) : (pattern == BRICKS ? vec3(0.4, 0.17, 0.1) : vec3(0.3, 0.29, 0.28));
        return shade(side, n, 1.0);
    }
    return background(ray);
}

vec3 finish(vec3 col) {
    col = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);
    return pow(col, vec3(1.0 / 2.2));
}
