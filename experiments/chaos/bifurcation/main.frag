// The image: the orbit density accumulated by orbits.frag, and along the
// bottom a strip plotting the Lyapunov exponent λ(r) of the same columns,
// filled down to zero: blue below (orbits attract their neighbours: a
// stable cycle), red above (neighbours fly apart: chaos).

void main() {
    vec2 uv = fragCoord / iResolution.xy;
    vec4 o = texture(orbits, uv);
    vec3 background = vec3(0.035, 0.04, 0.06);

    // The strip: the bottom 22% of the pane, λ from −3 (bottom) to +1.
    float strip = 0.22;
    if (uv.y < strip) {
        vec3 c = vec3(0.025, 0.028, 0.04);
        float lyap = o.w > 0.0 ? o.z / o.w : 0.0;
        float level = uv.y / strip * 4.0 - 3.0; // this pixel's λ value
        float px = 4.0 / (strip * iResolution.y); // λ per pixel
        if (o.w > 0.0 && ((level <= lyap && level >= 0.0) || (level >= lyap && level <= 0.0))) {
            c = lyap > 0.0 ? vec3(0.85, 0.25, 0.2) : vec3(0.2, 0.45, 0.9);
        }
        if (abs(level) < px) c = vec3(0.5);                       // zero
        if (abs(uv.y - strip) * iResolution.y < 1.0) c = vec3(0.3); // the strip's edge
        fragColor = vec4(c, 1.0);
        return;
    }

    // Density: the share of the time this column's orbit spends in this
    // pixel, scaled so that spreading evenly over the pane's height reads 1.
    float share = o.y > 0.0 ? o.x / o.y : 0.0;
    float v = share * iResolution.y;
    float b = 1.0 - exp(-v * exposure);
    // Mixed in display values: the dark background stays dark.
    fragColor = vec4(mix(background, vec3(1.0, 0.93, 0.8), b), 1.0);
}
