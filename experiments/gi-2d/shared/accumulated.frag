// The image for the two accumulating algorithms: the average light arriving
// at each texel so far (the `light` buffer's sum over its sample count),
// smoothly interpolated, with the scene's lights and walls drawn over it.

vec3 fluenceAt(vec2 p) {
    // Bilinear between texel centres (the buffer is not filterable).
    vec2 f = p - 0.5;
    ivec2 i = ivec2(floor(f));
    vec2 w = f - vec2(i);
    vec3 sum = vec3(0.0);
    for (int y = 0; y <= 1; y++) {
        for (int x = 0; x <= 1; x++) {
            vec4 a = texelFetch(light, clamp(i + ivec2(x, y), ivec2(0), textureSize(light, 0) - 1), 0);
            float k = (x == 1 ? w.x : 1.0 - w.x) * (y == 1 ? w.y : 1.0 - w.y);
            sum += k * a.rgb / max(a.a, 1.0);
        }
    }
    return sum;
}

void main() {
    vec2 p = fragCoord / iResolution.xy * vec2(textureSize(scene, 0));
    vec4 s = SCENE(ivec2(p));
    vec3 col = s.a > 0.5 ? surfaceColour(s) : fluenceAt(p);
    fragColor = vec4(finish(col), 1.0);
}
