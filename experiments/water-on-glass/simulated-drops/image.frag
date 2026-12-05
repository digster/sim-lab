// Simulated drops: the image pass. Every drop in the grid (the buffer
// `water`, see water.frag) is drawn as a paraboloid lens, its radius from
// its mass (radius ∝ √mass: a drop spreads on the glass rather than piling
// up); where drops overlap, the taller one shows. Wet paths left by moving
// drops clear the fog. The window itself is ../shared/window.glsl.

#define CELL(c) texelFetch(water, c, 0)

void main() {
    ivec2 size = textureSize(water, 0);
    // This pixel in cell units.
    vec2 cp = fragCoord / iResolution.xy * vec2(size);
    ivec2 base = ivec2(floor(cp));
    float height = 0.0;
    vec2 slope = vec2(0.0);
    for (int dy = -2; dy <= 2; dy++) {
        for (int dx = -2; dx <= 2; dx++) {
            ivec2 n = base + ivec2(dx, dy);
            if (n.x < 0 || n.y < 0 || n.x >= size.x || n.y >= size.y) {
                continue;
            }
            vec4 s = CELL(n);
            if (s.x < 0.004) {
                continue;
            }
            float r = 0.42 * sqrt(s.x);
            vec2 d = cp - (vec2(n) + 0.5 + s.yz);
            // A sliding drop is drawn a little longer than wide.
            if (s.x > stickiness) {
                d.y *= 0.8;
            }
            float h = r * (1.0 - dot(d, d) / (r * r));
            if (h > height) {
                height = h;
                slope = -2.0 * d / r;
            }
        }
    }
    // Wetness, bilinear between cells (the buffer is read texel by texel).
    vec2 g = cp - 0.5;
    ivec2 g0 = clamp(ivec2(floor(g)), ivec2(0), size - 1);
    ivec2 g1 = clamp(g0 + 1, ivec2(0), size - 1);
    vec2 f = fract(g);
    float wet = mix(mix(CELL(g0).w, CELL(ivec2(g1.x, g0.y)).w, f.x), mix(CELL(ivec2(g0.x, g1.y)).w, CELL(g1).w, f.x), f.y);

    if (show == 1) {
        fragColor = vec4(vec3(height), 1.0);
        return;
    }
    if (show == 2) {
        fragColor = vec4(vec3(wet), 1.0);
        return;
    }
    float fogAmount = fog * (1.0 - smoothstep(0.0, 0.6, wet)) * (1.0 - step(0.0001, height));
    fragColor = vec4(window(fragCoord, slope, fogAmount), 1.0);
}
