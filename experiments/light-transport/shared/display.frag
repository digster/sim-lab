// The image pass the three renderers share: the average of all samples so
// far (sum ÷ count, from the buffer `accum`), exposed, tone-mapped and
// converted to display values.

void main() {
    vec4 sum = texture(accum, fragCoord / iResolution.xy);
    vec3 col = sum.a > 0.0 ? sum.rgb / sum.a : vec3(0.0);
    col *= exposure;
    // Narkowicz's ACES fit, then gamma.
    col = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);
    fragColor = vec4(pow(col, vec3(1.0 / 2.2)), 1.0);
}
