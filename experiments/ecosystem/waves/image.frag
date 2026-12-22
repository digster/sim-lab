// The image pass: prey as grass-green, predators as red over it. The buffer is
// half the pane's size and is interpolated by hand (32-bit floats cannot be
// filtered on every GPU).

vec2 herds(vec2 texel) {
    ivec2 size = textureSize(herd, 0);
    vec2 t = texel - 0.5;
    ivec2 i = ivec2(floor(t));
    vec2 f = t - vec2(i);
    vec2 a = texelFetch(herd, (i + size) % size, 0).rg;
    vec2 b = texelFetch(herd, (i + ivec2(1, 0) + size) % size, 0).rg;
    vec2 c = texelFetch(herd, (i + ivec2(0, 1) + size) % size, 0).rg;
    vec2 d = texelFetch(herd, (i + ivec2(1, 1) + size) % size, 0).rg;
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
void main() {
    vec2 size = vec2(textureSize(herd, 0));
    vec2 q = fragCoord / iResolution.xy * size;
    vec2 s = herds(q);
    vec3 col;
    if (look == 1) col = mix(vec3(0.05, 0.05, 0.07), vec3(0.85, 0.93, 0.55), clamp(s.x, 0.0, 1.0));
    else if (look == 2) col = mix(vec3(0.05, 0.05, 0.07), vec3(1.0, 0.55, 0.38), clamp(s.y * 1.7, 0.0, 1.0));
    else {
        vec3 land = mix(vec3(0.09, 0.075, 0.07), vec3(0.32, 0.62, 0.30), smoothstep(0.0, 1.0, s.x));
        col = mix(land, vec3(0.93, 0.33, 0.20), clamp(s.y * 1.9, 0.0, 1.0) * 0.85);
        // Light from the top left on the heaps of prey, to tell which way a wave goes.
        float dx = herds(q + vec2(1.0, 0.0)).x - herds(q - vec2(1.0, 0.0)).x;
        float dy = herds(q + vec2(0.0, 1.0)).x - herds(q - vec2(0.0, 1.0)).x;
        col *= 1.0 + 1.4 * clamp(dx - dy, -0.35, 0.35);
    }
    fragColor = vec4(col, 1.0);
}
