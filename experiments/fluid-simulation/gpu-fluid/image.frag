// The image: the dye, or one of the solver's own buffers (View).

void main() {
    vec2 uv = fragCoord / iResolution.xy;
    vec3 col;
    if (view == 1) {
        // Velocity: direction as hue, speed as brightness.
        vec2 v = texture(projected, uv).xy;
        float angle = atan(v.y, v.x) / 6.2831853 + 0.5;
        col = hue(angle) * (1.0 - exp(-length(v) * 1.5));
    } else if (view == 2) {
        // Pressure: blue below zero, orange above.
        float pr = texelFetch(pressure, ivec2(uv * vec2(textureSize(pressure, 0))), 0).x;
        col = pr > 0.0 ? vec3(1.0, 0.55, 0.2) * (1.0 - exp(-pr * 0.8)) : vec3(0.2, 0.5, 1.0) * (1.0 - exp(pr * 0.8));
    } else if (view == 3) {
        // Vorticity: which way and how fast it spins.
        float w = curlAt(ivec2(uv * vec2(textureSize(projected, 0))));
        col = w > 0.0 ? vec3(0.95, 0.3, 0.35) * (1.0 - exp(-w * 4.0)) : vec3(0.3, 0.75, 0.95) * (1.0 - exp(w * 4.0));
    } else if (view == 4) {
        // What projection left behind: should be close to black.
        ivec2 p = ivec2(uv * vec2(textureSize(projected, 0)));
        float div = 0.5 * ((CELL(projected, p + ivec2(1, 0)).x - CELL(projected, p - ivec2(1, 0)).x)
            + (CELL(projected, p + ivec2(0, 1)).y - CELL(projected, p - ivec2(0, 1)).y));
        col = vec3(abs(div) * 20.0);
    } else {
        vec3 dyeColour = texture(dye, uv).rgb;
        col = 1.0 - exp(-dyeColour * 1.6);
        col = pow(col, vec3(0.9));
    }
    fragColor = vec4(col + vec3(0.012, 0.012, 0.02), 1.0);
}
