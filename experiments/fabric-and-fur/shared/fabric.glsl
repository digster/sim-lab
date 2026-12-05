// What every Fabric and Fur algorithm shares: the camera, a studio with a
// warm key light and a cool rim light (fibres show their character at the
// edges, so the rim matters), two objects (a cushion for the cloths, a ball
// for hair and fur) and the tone mapping.

const float PI = 3.14159265;

struct Ray {
    vec3 origin;
    vec3 dir;
};

Ray cameraRay(vec2 pixel) {
    vec2 ndc = pixel / iResolution.xy * 2.0 - 1.0;
    vec4 far = inverseViewProjection * vec4(ndc, 1.0, 1.0);
    return Ray(cameraPosition, normalize(far.xyz / far.w - cameraPosition));
}

// The key light: warm, up and to the left, in front.
vec3 keyDirection() {
    return normalize(vec3(-0.6, 0.7, 0.45));
}

vec3 keyColor() {
    return vec3(3.0, 2.8, 2.5);
}

// The rim light: cool, behind and to the right.
vec3 rimDirection() {
    return normalize(vec3(0.75, 0.35, -0.6));
}

vec3 rimColor() {
    return vec3(1.4, 1.7, 2.2);
}

vec3 backdrop(vec3 d) {
    return mix(vec3(0.015, 0.014, 0.016), vec3(0.06, 0.06, 0.07), smoothstep(-0.3, 0.8, d.y));
}

// Light arriving from the whole studio at a surface facing n, diffusely.
vec3 ambient(vec3 n) {
    return mix(vec3(0.03, 0.03, 0.035), vec3(0.12, 0.12, 0.14), n.y * 0.5 + 0.5);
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

// ---------------------------------------------------------------- cushion

// A plump cushion: a rounded slab, puffed up in the middle and pinched at
// the corners.
float cushionSDF(vec3 p) {
    vec3 q = abs(p) - vec3(1.05, 0.12, 1.05);
    float box = length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - 0.22;
    float puff = 0.16 * cos(p.x * 1.4) * cos(p.z * 1.4);
    return (box - puff) * 0.8;
}

vec3 cushionNormal(vec3 p) {
    const vec2 k = vec2(1.0, -1.0);
    const float h = 5e-4;
    return normalize(k.xyy * cushionSDF(p + k.xyy * h) + k.yyx * cushionSDF(p + k.yyx * h)
        + k.yxy * cushionSDF(p + k.yxy * h) + k.xxx * cushionSDF(p + k.xxx * h));
}

float traceCushion(Ray r) {
    float t = 0.0;
    for (int i = 0; i < 128; i++) {
        float d = cushionSDF(r.origin + r.dir * t);
        if (d < 1e-4) {
            return t;
        }
        t += d;
        if (t > 30.0) {
            break;
        }
    }
    return -1.0;
}

// Soft shadow of the cushion on the floor and on itself, towards `l`.
float cushionShadow(vec3 p, vec3 l) {
    float lit = 1.0;
    float t = 0.03;
    for (int i = 0; i < 32; i++) {
        float h = cushionSDF(p + l * t);
        lit = min(lit, 10.0 * h / t);
        t += clamp(h, 0.02, 0.25);
        if (lit < 0.01 || t > 5.0) {
            break;
        }
    }
    return clamp(lit, 0.0, 1.0);
}

// The floor under the cushion: a dark wooden table.
vec3 shadeFloor(vec3 p) {
    vec3 albedo = vec3(0.09, 0.06, 0.045) * (0.8 + 0.4 * noise(vec2(p.x * 2.0, p.z * 30.0)));
    float s = cushionShadow(p, keyDirection());
    return albedo / PI * keyColor() * keyDirection().y * s + albedo * ambient(vec3(0.0, 1.0, 0.0));
}

// Everything but the object: the table below, the backdrop beyond.
vec3 room(Ray r, float floorY) {
    if (r.dir.y < 0.0) {
        float t = (floorY - r.origin.y) / r.dir.y;
        vec3 col = shadeFloor(r.origin + r.dir * t);
        return mix(col, backdrop(r.dir), smoothstep(8.0, 25.0, t));
    }
    return backdrop(r.dir);
}

vec3 finish(vec3 col) {
    col = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);
    return pow(col, vec3(1.0 / 2.2));
}
