// Tracing a ray through the scene by sphere tracing the distance field:
// step by the distance to the nearest solid texel (nothing can be closer),
// until a solid texel is reached or the ray leaves the buffer or `reach`.
// (A first version decided "hit" by the distance falling below a
// threshold, which treated rays along the grid's axes differently from
// diagonal ones and drew stars round every light.)
// Returns the light found (rgb) and 1 − whether anything was hit (a: 1 if
// the ray got through). Used by Distance Field and Radiance Cascades.

float distanceAt(vec2 p) {
    vec2 seed = texelFetch(field, ivec2(p), 0).xy;
    return distance(p, seed);
}

vec4 traceField(vec2 origin, vec2 dir, float start, float reach) {
    float t = start;
    vec2 size = vec2(textureSize(scene, 0));
    for (int i = 0; i < 64; i++) {
        vec2 p = origin + dir * t;
        if (p.x < 0.0 || p.y < 0.0 || p.x >= size.x || p.y >= size.y || t > reach) {
            return vec4(0.0, 0.0, 0.0, 1.0);
        }
        // Hit: the texel here is solid (tested directly, the same for every
        // direction).
        vec4 s = SCENE(ivec2(p));
        if (s.a > 0.5) {
            return vec4(s.rgb, 0.0);
        }
        // Safe step: the nearest solid texel's centre is d away, and its
        // square reaches at most √½ towards us.
        t += max(distanceAt(p) - 0.71, 0.5);
    }
    return vec4(0.0, 0.0, 0.0, 1.0);
}
