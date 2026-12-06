// Radiance Cascades, cascade 2: trace this texel's direction over its own
// interval; if the interval is clear, add what cascade 3 (just computed,
// listed before this one) sees beyond it, interpolated between its four
// nearest probes and averaged over the four directions that split this one.

void main() {
    ivec2 t = ivec2(fragCoord);
    vec4 r = intervalRadiance(2, t);
    if (r.a > 0.0) {
        vec3 beyond = vec3(0.0);
        for (int i = 0; i < 16; i++) {
            float w;
            ivec2 u = upperTexel(2, t, i, w);
            beyond += w * texelFetch(c3, u, 0).rgb;
        }
        r.rgb += beyond;
    }
    fragColor = r;
}
