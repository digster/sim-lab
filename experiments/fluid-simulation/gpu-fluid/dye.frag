// Dye: carried by the divergence-free velocity, at the pane's full
// resolution, fading slowly. The pointer and the jets add colour.

void main() {
    vec2 res = iResolution.xy;
    vec2 uv = fragCoord / res;
    // Velocity is in simulation cells per step; this buffer is finer.
    vec2 cellsToTexels = res / vec2(textureSize(projected, 0));
    vec2 v = texture(projected, uv).xy * cellsToTexels;
    vec3 colour = texture(dye, (fragCoord - v) / res).rgb * dyeFade;

    if (iMouse.z > 0.5) {
        vec2 d = fragCoord - iMouse.xy;
        colour += hue(fract(iTime * 0.1)) * 0.25 * exp(-dot(d, d) / (0.0006 * res.y * res.y));
    }
    if (jets != 0) {
        for (int i = 0; i < 2; i++) {
            vec2 at;
            vec2 dir;
            vec3 tint;
            jet(i, iTime, at, dir, tint);
            vec2 d = fragCoord - at * res;
            colour += tint * 0.16 * exp(-dot(d, d) / (0.0004 * res.y * res.y));
        }
    }
    fragColor = vec4(min(colour, vec3(4.0)), 1.0);
}
