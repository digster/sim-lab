// Paper, and chance: noise on whole-number hashes, the same on every machine.

uint scramble(uvec2 v) {
    v = v * 1664525u + 1013904223u;
    v.x += v.y * 1664525u;
    v.y += v.x * 1664525u;
    v ^= v >> 16u;
    v.x += v.y * 1664525u;
    return v.x ^ (v.x >> 16u);
}
float chance(ivec2 p) {
    return float(scramble(uvec2(p + 32768)) & 0xffffffu) / 16777216.0;
}
float smoothNoise(vec2 p) {
    ivec2 i = ivec2(floor(p));
    vec2 f = p - vec2(i);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(chance(i), chance(i + ivec2(1, 0)), f.x), mix(chance(i + ivec2(0, 1)), chance(i + ivec2(1, 1)), f.x), f.y);
}
/** Height of rough paper, 0 in its hollows to 1 on its tops. `p` in points of the pane. */
float paperHeight(vec2 p) {
    // Cold-pressed paper: rounded bumps a few points across, on broader waves.
    float a = smoothNoise(p * 0.21 + 3.0);
    float b = smoothNoise(p * 0.47 + 19.0);
    float c = smoothNoise(p * 1.03 + 71.0);
    float broad = smoothNoise(p * 0.05);
    return clamp(0.42 * a + 0.34 * b + 0.16 * c + 0.16 * broad - 0.04, 0.0, 1.0);
}
