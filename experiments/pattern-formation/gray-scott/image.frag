// The image pass: shows the concentration of V from the buffer `chem`.
// The buffer is half the pane's size and stored in 32-bit floats, which
// cannot be filtered on every GPU, so it is interpolated here by hand.

// V at a point of the buffer (in its texels), bilinear between the four
// nearest texels, wrapping like the simulation.
float concentration(vec2 texel) {
    ivec2 size = textureSize(chem, 0);
    vec2 t = texel - 0.5;
    ivec2 i = ivec2(floor(t));
    vec2 f = t - vec2(i);
    float a = texelFetch(chem, (i + size) % size, 0).g;
    float b = texelFetch(chem, (i + ivec2(1, 0) + size) % size, 0).g;
    float c = texelFetch(chem, (i + ivec2(0, 1) + size) % size, 0).g;
    float d = texelFetch(chem, (i + ivec2(1, 1) + size) % size, 0).g;
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
    vec2 size = vec2(textureSize(chem, 0));
    vec2 texel = fragCoord / iResolution.xy * size;
    float v = concentration(texel);
    vec3 col;
    if (look == 1) {
        // The raw concentration.
        col = vec3(smoothstep(0.0, 0.4, v));
    } else if (look == 2) {
        // Ink on paper.
        col = mix(vec3(0.96, 0.94, 0.89), vec3(0.08, 0.07, 0.12), smoothstep(0.12, 0.32, v));
    } else {
        // Embossed: V as a height field, lit from the top left.
        float dx = concentration(texel + vec2(1.0, 0.0)) - concentration(texel - vec2(1.0, 0.0));
        float dy = concentration(texel + vec2(0.0, 1.0)) - concentration(texel - vec2(0.0, 1.0));
        vec3 n = normalize(vec3(-dx * 6.0, -dy * 6.0, 1.0));
        float light = clamp(dot(n, normalize(vec3(-0.5, 0.6, 0.6))), 0.0, 1.0);
        float t = smoothstep(0.08, 0.35, v);
        vec3 base = mix(vec3(0.03, 0.04, 0.07), tint, t);
        col = base * (0.35 + 0.85 * light) + vec3(0.6) * pow(light, 24.0) * t;
    }
    fragColor = vec4(col, 1.0);
}
