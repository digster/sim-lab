// Phase field, the picture: the square simulation fitted into the pane,
// ice drawn from the phase p with its edges shaded by p's slope (so the
// arms look ridged, like a crystal under a lens), water dark blue, and, if
// asked, the warmth latent heat leaves around the crystal.

vec4 fieldAt(vec2 uv) {
    return texture(field, uv);
}

void main() {
    // Fit the square into the pane.
    float side = min(iResolution.x, iResolution.y);
    vec2 uv = (fragCoord - 0.5 * (iResolution.xy - side)) / side;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) {
        fragColor = vec4(0.015, 0.02, 0.04, 1.0);
        return;
    }
    vec4 s = fieldAt(uv);
    float e = 1.0 / float(textureSize(field, 0).x);
    vec2 grad = vec2(fieldAt(uv + vec2(e, 0.0)).x - fieldAt(uv - vec2(e, 0.0)).x, fieldAt(uv + vec2(0.0, e)).x - fieldAt(uv - vec2(0.0, e)).x);
    vec3 water = vec3(0.02, 0.05, 0.1);
    if (show == 1) {
        // The temperature: undercooled water dark, warmed by latent heat
        // towards orange near the crystal.
        float T = clamp(s.y, 0.0, 1.0);
        water = mix(vec3(0.02, 0.04, 0.12), vec3(1.0, 0.45, 0.1), T);
    }
    float light = 0.5 + 0.5 * dot(normalize(vec3(grad * 4.0, 0.5)), normalize(vec3(-0.5, 0.6, 0.6)));
    vec3 ice = mix(vec3(0.55, 0.75, 0.95), vec3(1.0), light);
    vec3 col = mix(water, ice, smoothstep(0.3, 0.7, s.x));
    fragColor = vec4(col, 1.0);
}
