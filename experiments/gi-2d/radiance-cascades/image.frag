// Radiance Cascades, the image: the fluence at each point is cascade 0's
// four directions averaged, interpolated between its four nearest probes
// (probes every 2 texels); lights and walls drawn over it.

void main() {
    vec2 p = fragCoord / iResolution.xy * vec2(textureSize(scene, 0));
    vec4 s = SCENE(ivec2(p));
    if (s.a > 0.5) {
        fragColor = vec4(finish(surfaceColour(s)), 1.0);
        return;
    }
    ivec2 grid = textureSize(scene, 0) / ivec2(2);
    vec2 f = p / 2.0 - 0.5;
    ivec2 q0 = ivec2(floor(f));
    vec2 w = f - vec2(q0);
    vec3 fluence = vec3(0.0);
    for (int corner = 0; corner < 4; corner++) {
        ivec2 o = ivec2(corner % 2, corner / 2);
        ivec2 q = clamp(q0 + o, ivec2(0), grid - 1);
        float k = (o.x == 1 ? w.x : 1.0 - w.x) * (o.y == 1 ? w.y : 1.0 - w.y);
        for (int d = 0; d < 4; d++) {
            fluence += k * 0.25 * texelFetch(c0, q * 2 + ivec2(d % 2, d / 2), 0).rgb;
        }
    }
    fragColor = vec4(finish(fluence), 1.0);
}
