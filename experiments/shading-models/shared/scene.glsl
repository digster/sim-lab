// The scene every shading model in this experiment shares: a ball of
// radius 1 at the origin, resting on a checked floor at y = −1, lit by one
// warm key light (with a soft shadow) and a dim studio around it: a dark
// backdrop, a cool strip light on the right and a pale fill from above.
//
// Each algorithm's own .frag defines how the ball's surface reflects that
// light (its BRDF) and calls these helpers for everything else, so the
// models differ only where they really do. Listed in each manifest as
// "../shared/scene.glsl"; Sim Lab puts it in front of the algorithm's file.
//
// Lighting is computed in linear light; finish() tone-maps it and converts
// to the display values the surface stores.

const float PI = 3.14159265;

struct Ray {
    vec3 origin;
    vec3 dir;
};

// What a ray hit. object: 0 nothing, 1 the ball, 2 the floor.
struct Hit {
    float t;
    vec3 p;
    vec3 n;
    int object;
};

const int NOTHING = 0;
const int BALL = 1;
const int FLOOR = 2;

// The key light: a direction towards it, and its colour × intensity.
vec3 lightDirection() {
    return normalize(vec3(-0.55, 0.75, 0.45));
}

vec3 lightColor() {
    return vec3(3.2, 2.95, 2.6);
}

// The strip light: a narrow vertical band of cool light on the right.
vec3 stripDirection() {
    return normalize(vec3(0.95, 0.15, -0.25));
}

// A camera ray through this pixel, from the orbit camera.
Ray cameraRay(vec2 pixel) {
    vec2 ndc = pixel / iResolution.xy * 2.0 - 1.0;
    vec4 far = inverseViewProjection * vec4(ndc, 1.0, 1.0);
    return Ray(cameraPosition, normalize(far.xyz / far.w - cameraPosition));
}

// Nearest hit with the ball (radius 1 at the origin) or the floor (y = −1).
Hit traceScene(Ray ray) {
    Hit hit = Hit(1e9, vec3(0.0), vec3(0.0), NOTHING);
    float b = dot(ray.origin, ray.dir);
    float c = dot(ray.origin, ray.origin) - 1.0;
    float disc = b * b - c;
    if (disc > 0.0) {
        float t = -b - sqrt(disc);
        if (t > 0.0) {
            hit.t = t;
            hit.object = BALL;
        }
    }
    if (ray.dir.y < 0.0) {
        float t = (-1.0 - ray.origin.y) / ray.dir.y;
        if (t > 0.0 && t < hit.t) {
            hit.t = t;
            hit.object = FLOOR;
        }
    }
    hit.p = ray.origin + ray.dir * hit.t;
    hit.n = hit.object == BALL ? normalize(hit.p) : vec3(0.0, 1.0, 0.0);
    return hit;
}

// The studio as seen in a direction, without the key light (that arrives
// as direct light, so counting it here too would light the ball twice).
// `blur` (0..1) widens and dims the strip light the way a rough surface's
// reflection spreads it: a cheap stand-in for a prefiltered environment map.
vec3 environment(vec3 dir, float blur) {
    float up = dir.y;
    vec3 col = mix(vec3(0.012, 0.012, 0.016), vec3(0.06, 0.065, 0.08), smoothstep(-0.3, 0.9, up));
    // A large softbox overhead.
    col += vec3(0.32, 0.33, 0.36) * smoothstep(0.72 - 0.45 * blur, 0.9 - 0.15 * blur, up);
    // The strip: narrow when sharp, wider and dimmer when blurred, keeping
    // roughly the same energy.
    float width = 0.04 + 0.5 * blur * blur;
    float s = dot(normalize(vec3(dir.x, 0.0, dir.z) + 1e-5), normalize(vec3(stripDirection().x, 0.0, stripDirection().z)));
    float band = smoothstep(cos(width + 0.04), cos(width), s) * smoothstep(0.7 + blur, 0.1, abs(dir.y - 0.15));
    col += vec3(1.1, 1.35, 1.8) * band * (0.04 / width);
    // Below the horizon a reflection sees the lit floor (its average
    // brightness), which camera rays never reach here: they hit the floor.
    vec3 floorLight = vec3(0.16, 0.155, 0.145);
    return mix(col, floorLight, smoothstep(0.02 + 0.1 * blur, -0.12 - 0.25 * blur, up));
}

// Light arriving at a surface facing `n` from the whole studio, diffusely
// (the cosine-weighted average of environment(), approximated in closed
// form), plus the floor's bounce from below.
vec3 environmentDiffuse(vec3 n) {
    vec3 sky = mix(vec3(0.03, 0.032, 0.04), vec3(0.16, 0.17, 0.19), n.y * 0.5 + 0.5);
    vec3 strip = vec3(0.10, 0.13, 0.17) * max(dot(n, stripDirection()), 0.0);
    vec3 bounce = vec3(0.12, 0.115, 0.105) * max(-n.y, 0.0);
    return sky + strip + bounce;
}

// How much of the key light reaches p past the ball: a soft shadow from
// the sphere's closest approach to the shadow ray (Inigo Quilez's
// analytic sphere soft shadow).
float ballShadow(vec3 p) {
    vec3 l = lightDirection();
    float b = dot(p, l);
    if (b > 0.0) {
        return 1.0;
    }
    float h = sqrt(max(dot(p, p) - b * b, 0.0)) - 1.0;
    return smoothstep(0.0, 1.0, clamp(6.0 * h / max(-b, 1e-3), 0.0, 1.0));
}

// Ambient occlusion of the floor by the ball: how much of the sky the
// sphere hides from p (analytic, for a sphere).
float ballOcclusion(vec3 p, vec3 n) {
    vec3 d = -p;
    float l = length(d);
    return 1.0 - max(dot(n, d / l), 0.0) / (l * l) * 0.9;
}

// The floor: a soft grey checkerboard, diffuse, in the key light's shadow.
vec3 shadeFloor(Hit hit, Ray ray) {
    vec2 q = floor(hit.p.xz * 1.0);
    float check = mod(q.x + q.y, 2.0);
    vec3 albedo = mix(vec3(0.20), vec3(0.32), check);
    // Fade the checks with distance, before they alias.
    albedo = mix(albedo, vec3(0.26), smoothstep(6.0, 20.0, hit.t));
    float diffuse = max(dot(hit.n, lightDirection()), 0.0) * ballShadow(hit.p);
    vec3 col = albedo / PI * lightColor() * diffuse + albedo * environmentDiffuse(hit.n) * ballOcclusion(hit.p, hit.n);
    // Fade into the backdrop far away.
    return mix(col, environment(ray.dir, 1.0), smoothstep(10.0, 30.0, hit.t));
}

// Schlick's Fresnel approximation: reflectance at angle, from F0 (head on).
vec3 fresnelSchlick(vec3 f0, float cosTheta) {
    return f0 + (1.0 - f0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

// A colour parameter (display values) as linear reflectance.
vec3 linear(vec3 display) {
    return pow(display, vec3(2.2));
}

// Tone map (Narkowicz's fit of ACES) and convert to display values.
vec3 finish(vec3 col) {
    col *= 0.9;
    col = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);
    return pow(col, vec3(1.0 / 2.2));
}

// Everything but the ball: the colour of a ray that hit the floor or
// nothing. Algorithms call it for non-ball pixels.
vec3 shadeBackground(Hit hit, Ray ray) {
    return hit.object == FLOOR ? shadeFloor(hit, ray) : environment(ray.dir, 0.0);
}
