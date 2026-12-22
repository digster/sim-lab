// The colour of the wing's scales for every slant of the light, worked out
// once: a table from left (light grazing) to right (light straight on).
//
// A scale of a morpho carries ridges, and every ridge a stack of shelves of
// chitin with gaps between them. Ridges cover about three quarters of the scale, and stand
// closer than a wavelength, so light meets a mean of chitin and gap.

void main() {
    if (iStep > 0) {
        fragColor = texelFetch(table_, ivec2(fragCoord), 0);
        return;
    }
    float cosine = max(fragCoord.x / iResolution.x, 0.02);
    float gap = filled == 0 ? 1.0 : filled == 1 ? 1.33 : filled == 2 ? 1.36 : 1.52;
    float chitin = mix(gap, 1.56, 0.75);
    vec3 c = vec3(0.0);
    float white = 0.0;
    for (int i = 0; i < 40; i++) {
        float wave = 384.0 + 8.0 * float(i);
        // Light enters the wet wing through the liquid; seen from there the slant is less.
        float steep = sqrt(1.0 - (1.0 - cosine * cosine) / (gap * gap));
        // Shelves are not all the same: average over a few thicknesses.
        float r = 0.0;
        for (int k = -2; k <= 2; k++) {
            float s = 1.0 + 0.035 * float(k) * uneven;
            r += stack(wave / gap, steep, vec2(chitin, 0.008) / gap, shelf * s, vec2(1.0, 0.0), space * s, shelves, vec2(1.56, 0.06) / gap) / 5.0;
        }
        c += r * colourOf(wave) / 40.0;
        white += lobe(wave, 560.0, 46.0, 42.0) / 40.0;
    }
    fragColor = vec4(c / white, 1.0);
}
