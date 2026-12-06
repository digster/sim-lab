// What every 2D Global Illumination algorithm shares: the scene (lights and
// walls you paint), reading it, the starting picture, and the tone curve.
//
// The buffer `scene` (half the pane's size) holds, per texel, the light it
// emits (rgb) and whether it is solid (a = 1: a light or a wall; walls
// emit nothing and absorb everything). Light travels in straight lines
// between solid texels: the question every algorithm answers is how much
// light reaches each empty texel from all directions (its fluence).

const float PI = 3.14159265;
const float TAU = 6.28318531;

#define SCENE(c) texelFetch(scene, clamp(c, ivec2(0), ivec2(textureSize(scene, 0)) - 1), 0)

float hash12(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}

vec3 hueColour(float hueDegrees) {
    vec3 k = vec3(0.0, 2.0 / 3.0, 1.0 / 3.0);
    return clamp(abs(fract(hueDegrees / 360.0 + k) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
}

float segmentDistance(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-9), 0.0, 1.0);
    return length(pa - ba * h);
}

float boxDistance(vec2 p, vec2 centre, vec2 half) {
    vec2 d = abs(p - centre) - half;
    return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}

// The starting scene, in units of the pane's height (x from 0 to its
// aspect ratio): three walls, a block and three lights, so something is
// lit before anything is painted.
vec4 startingScene(vec2 p, float aspect) {
    vec2 q = vec2(p.x / aspect, p.y);
    vec4 s = vec4(0.0);
    if (boxDistance(q, vec2(0.48, 0.45), vec2(0.012, 0.26)) < 0.0
        || boxDistance(q, vec2(0.42, 0.8), vec2(0.2, 0.012)) < 0.0
        || boxDistance(q, vec2(0.78, 0.35), vec2(0.04, 0.04)) < 0.0
        || boxDistance(q, vec2(0.2, 0.15), vec2(0.1, 0.01)) < 0.0) {
        s = vec4(0.0, 0.0, 0.0, 1.0);
    }
    if (length((q - vec2(0.25, 0.42)) * vec2(aspect, 1.0)) < 0.035) {
        s = vec4(vec3(1.0, 0.55, 0.2) * 3.0, 1.0);
    }
    if (length((q - vec2(0.8, 0.7)) * vec2(aspect, 1.0)) < 0.03) {
        s = vec4(vec3(0.2, 0.7, 1.0) * 3.0, 1.0);
    }
    if (length((q - vec2(0.62, 0.12)) * vec2(aspect, 1.0)) < 0.02) {
        s = vec4(vec3(1.0) * 3.0, 1.0);
    }
    return s;
}

// What a texel of the scene looks like where it is solid: a light its
// colour, a wall dark grey.
vec3 surfaceColour(vec4 s) {
    return dot(s.rgb, vec3(1.0)) > 0.0 ? s.rgb : vec3(0.08);
}

vec3 finish(vec3 col) {
    col *= exp2(exposure);
    col = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);
    return pow(col, vec3(1.0 / 2.2));
}
