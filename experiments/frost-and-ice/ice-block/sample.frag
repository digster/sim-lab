// Ice block: the buffer pass. Each step traces one random path per pixel
// through a block of ice and adds it to `accum` (display.frag shows the
// average). A small path tracer, like Glass' Frosted Glass, with what makes
// ice look like ice rather than glass:
//
// - **Index 1.31**, lower than glass: less bending, a critical angle of 50°.
// - **Air bubbles.** Water freezes from the outside in, pushing dissolved
//   air ahead of the ice, so a cube's last part to freeze, its middle, is
//   cloudy with bubbles. Light inside the ice meeting a bubble goes from
//   ice into air, the "wrong" way: past 50° it is totally reflected, so
//   bubbles look silvery, like mirror beads.
// - **Cracks**: thin sheets of air inside the ice. A crack a few hundred
//   nanometres thick is a thin film: it reflects light in interference
//   colours, and past the critical angle it reflects everything.
// - **Absorption**: ice is very slightly blue (it absorbs red), visible
//   through thick ice.
//
// At every surface the path reflects with the probability Fresnel gives
// (or, for a crack, with the film's mean reflectance, the colour carried as
// a weight) and refracts otherwise. The studio and the slate it stands on
// are the scene.

const float PI = 3.14159265;
const float ICE = 1.31;
const float EPS = 1e-3;
const int BUBBLES = 48;
const int CRACKS = 3;

struct Ray {
    vec3 origin;
    vec3 dir;
};

Ray cameraRay(vec2 pixel) {
    vec2 ndc = pixel / iResolution.xy * 2.0 - 1.0;
    vec4 far = inverseViewProjection * vec4(ndc, 1.0, 1.0);
    return Ray(cameraPosition, normalize(far.xyz / far.w - cameraPosition));
}

uint pcg(uint v) {
    uint state = v * 747796405u + 2891336453u;
    uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
    return (word >> 22u) ^ word;
}

float random(inout uint seed) {
    seed = pcg(seed);
    return float(seed) / 4294967296.0;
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

vec3 hash3(float n) {
    return fract(sin(vec3(n, n + 1.7, n + 3.1) * vec3(43758.5453, 22578.145, 19642.349)));
}

// ---------------------------------------------------------------- the block

vec2 rotate(vec2 v, float a) {
    return vec2(cos(a) * v.x - sin(a) * v.y, sin(a) * v.x + cos(a) * v.y);
}

float iceSDF(vec3 p) {
    p.xz = rotate(p.xz, 0.5);
    vec3 q = abs(p) - vec3(0.62);
    return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - 0.1;
}

vec3 iceNormal(vec3 p) {
    const vec2 k = vec2(1.0, -1.0);
    const float h = 5e-4;
    return normalize(k.xyy * iceSDF(p + k.xyy * h) + k.yyx * iceSDF(p + k.yyx * h) + k.yxy * iceSDF(p + k.yxy * h)
        + k.xxx * iceSDF(p + k.xxx * h));
}

float traceIce(Ray r) {
    float t = 0.0;
    for (int i = 0; i < 128; i++) {
        float d = iceSDF(r.origin + r.dir * t);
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

float exitIce(vec3 p, vec3 d) {
    float t = 0.0;
    for (int i = 0; i < 96; i++) {
        float s = -iceSDF(p + d * t);
        if (s < 2e-4) {
            break;
        }
        t += s;
    }
    return t;
}

// Bubble k: centre (xyz) and radius (w). Most crowd the middle, small; a
// few larger ones are scattered further out.
vec4 bubble(int k) {
    vec3 h = hash3(float(k) * 1.37 + 0.5);
    float spread = k < 36 ? 0.22 : 0.48;
    float radius = k < 36 ? mix(0.008, 0.03, h.x) : mix(0.02, 0.06, h.y);
    return vec4((hash3(float(k) * 7.1) - 0.5) * 2.0 * spread, radius * bubbles);
}

// Crack k: a disc of radius w around a point, across a plane with normal n.
vec4 crackPlane(int k, out vec3 centre) {
    vec3 h = hash3(float(k) * 3.3 + 11.0);
    centre = (h - 0.5) * 0.6;
    vec3 n = normalize(hash3(float(k) * 5.9 + 2.0) - 0.5);
    return vec4(n, 0.35 + 0.15 * h.x);
}

// The reflectance of a thin air gap (thickness `nm`) in ice, by wavelength
// band, for incidence cosine c (in the ice): Airy's formula with ice on both
// sides; past the critical angle, total reflection.
vec3 gapReflectance(float nm, float c) {
    float sin1 = sqrt(max(1.0 - c * c, 0.0));
    float sin2 = ICE * sin1;
    if (sin2 >= 1.0) {
        return vec3(1.0);
    }
    float cos2 = sqrt(1.0 - sin2 * sin2);
    // Ice to air, both polarisations (air to ice is the same with its sign
    // flipped, which the formula below accounts for).
    vec2 r = vec2((ICE * c - cos2) / (ICE * c + cos2), (c - ICE * cos2) / (c + ICE * cos2));
    vec3 lambda = vec3(620.0, 540.0, 450.0);
    vec3 col = vec3(0.0);
    for (int i = 0; i < 3; i++) {
        float delta = 4.0 * PI * nm * cos2 / lambda[i];
        // |r − r e^{iδ}|² / |1 − r² e^{iδ}|², per polarisation.
        vec2 num = 2.0 * r * r * (1.0 - cos(delta));
        vec2 den = 1.0 + r * r * r * r - 2.0 * r * r * cos(delta);
        col[i] = 0.5 * (num.x / den.x + num.y / den.y);
    }
    return col;
}

// ---------------------------------------------------------------- the room

vec3 key() {
    return normalize(vec3(-0.6, 0.55, 0.45));
}

vec3 studio(vec3 d) {
    vec3 col = mix(vec3(0.02, 0.025, 0.04), vec3(0.1, 0.13, 0.18), smoothstep(-0.2, 0.8, d.y));
    // A big cold window behind and a warm strip to the right.
    float around = atan(d.x, -d.z);
    col += vec3(1.4, 1.6, 1.9) * smoothstep(0.55, 0.45, abs(around)) * smoothstep(0.0, 0.1, d.y) * smoothstep(0.75, 0.6, d.y);
    col += vec3(2.0, 1.4, 0.8) * smoothstep(0.06, 0.04, abs(around - 1.7)) * smoothstep(0.6, 0.4, abs(d.y - 0.2));
    col += vec3(25.0) * smoothstep(0.999, 0.9995, dot(d, key()));
    return col;
}

// The slate under the block, lit by the key light (shadowed softly by the
// block, which lets some light through).
vec3 slate(vec3 p) {
    float lit = 1.0;
    float t = 0.05;
    for (int i = 0; i < 32; i++) {
        float h = iceSDF(p + key() * t);
        lit = min(lit, 8.0 * h / t);
        t += clamp(h, 0.03, 0.3);
    }
    lit = mix(0.35, 1.0, clamp(lit, 0.0, 1.0));
    float g = 0.5 + 0.5 * sin(p.x * 3.0 + sin(p.z * 2.0));
    vec3 albedo = mix(vec3(0.06, 0.065, 0.07), vec3(0.1, 0.105, 0.11), g);
    return albedo * (vec3(2.4) * max(key().y, 0.0) * lit + vec3(0.2, 0.25, 0.3));
}

// ---------------------------------------------------------------- tracing

vec3 radiance(Ray ray, inout uint seed) {
    vec3 through = vec3(1.0);
    bool inIce = false;
    vec3 sigma = vec3(0.12, 0.04, 0.015) * absorption;
    for (int event = 0; event < 24; event++) {
        if (!inIce) {
            float t = traceIce(ray);
            float floorT = ray.dir.y < 0.0 ? (-0.72 - ray.origin.y) / ray.dir.y : -1.0;
            if (t < 0.0 || (floorT > 0.0 && floorT < t)) {
                if (floorT > 0.0) {
                    return through * slate(ray.origin + ray.dir * floorT);
                }
                return through * studio(ray.dir);
            }
            vec3 p = ray.origin + ray.dir * t;
            vec3 n = iceNormal(p);
            float F = fresnel(clamp(-dot(ray.dir, n), 0.0, 1.0), 1.0 / ICE);
            if (random(seed) < F) {
                ray = Ray(p + n * EPS, reflect(ray.dir, n));
            } else {
                ray = Ray(p - n * EPS, refract(ray.dir, n, 1.0 / ICE));
                inIce = true;
            }
            continue;
        }
        // Inside: the nearest of the block's surface, a bubble, a crack.
        float far = exitIce(ray.origin, ray.dir);
        float nearest = far;
        int kind = 0;
        vec3 n = vec3(0.0);
        vec4 hitBubble = vec4(0.0);
        for (int k = 0; k < BUBBLES; k++) {
            vec4 b = bubble(k);
            vec3 o = ray.origin - b.xyz;
            float bb = dot(o, ray.dir);
            float c = dot(o, o) - b.w * b.w;
            float disc = bb * bb - c;
            if (disc > 0.0 && b.w > 0.0) {
                float tb = -bb - sqrt(disc);
                if (tb > 1e-4 && tb < nearest) {
                    nearest = tb;
                    kind = 1;
                    hitBubble = b;
                }
            }
        }
        float gap = 0.0;
        for (int k = 0; k < CRACKS; k++) {
            if (k >= cracks) {
                break;
            }
            vec3 centre;
            vec4 plane = crackPlane(k, centre);
            float dn = dot(ray.dir, plane.xyz);
            if (abs(dn) > 1e-5) {
                float tc = dot(centre - ray.origin, plane.xyz) / dn;
                if (tc > 1e-4 && tc < nearest && distance(ray.origin + ray.dir * tc, centre) < plane.w) {
                    nearest = tc;
                    kind = 2;
                    n = dn < 0.0 ? plane.xyz : -plane.xyz;
                    gap = 250.0 + 400.0 * hash3(float(k) + 0.3).z;
                }
            }
        }
        through *= exp(-sigma * nearest);
        vec3 p = ray.origin + ray.dir * nearest;
        if (kind == 0) {
            // Leaving the block (or totally reflected back in).
            vec3 outward = iceNormal(p);
            float F = fresnel(clamp(dot(ray.dir, outward), 0.0, 1.0), ICE);
            if (random(seed) < F) {
                ray = Ray(p - outward * EPS, reflect(ray.dir, outward));
            } else {
                ray = Ray(p + outward * EPS, refract(ray.dir, -outward, ICE));
                inIce = false;
            }
        } else if (kind == 1) {
            // A bubble: ice to air.
            vec3 bn = normalize(p - hitBubble.xyz);
            float F = fresnel(clamp(-dot(ray.dir, bn), 0.0, 1.0), ICE);
            if (random(seed) < F) {
                ray = Ray(p + bn * EPS, reflect(ray.dir, bn));
            } else {
                // Through the air inside and back into the ice beyond.
                vec3 d = refract(ray.dir, bn, ICE);
                vec3 o = p - bn * EPS - hitBubble.xyz;
                float t2 = -dot(o, d) + sqrt(max(dot(o, d) * dot(o, d) - dot(o, o) + hitBubble.w * hitBubble.w, 0.0));
                vec3 q = p - bn * EPS + d * t2;
                vec3 qn = normalize(q - hitBubble.xyz);
                ray = Ray(q + qn * EPS, refract(d, -qn, 1.0 / ICE));
            }
        } else {
            // A crack: a thin film of air.
            vec3 R = gapReflectance(gap, clamp(-dot(ray.dir, n), 0.0, 1.0));
            float pr = clamp((R.r + R.g + R.b) / 3.0, 0.02, 0.98);
            if (random(seed) < pr) {
                through *= R / pr;
                ray = Ray(p + n * EPS, reflect(ray.dir, n));
            } else {
                through *= (1.0 - R) / (1.0 - pr);
                ray = Ray(p - n * EPS, ray.dir);
            }
        }
    }
    return vec3(0.0);
}

void main() {
    uint seed = pcg(uint(fragCoord.x) + pcg(uint(fragCoord.y) + pcg(uint(iStep) * 9781u + 1u)));
    vec2 jitter = vec2(random(seed), random(seed)) - 0.5;
    vec3 L = radiance(cameraRay(fragCoord + jitter), seed);
    if (any(isnan(L)) || any(isinf(L))) {
        L = vec3(0.0);
    }
    fragColor = texelFetch(accum, ivec2(fragCoord), 0) + vec4(min(L, vec3(10.0)), 1.0);
}
