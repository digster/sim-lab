// The colours of the feather's four zones for every slant of the light, a row
// for each, worked out once.
//
// Under the skin of a barbule lies a lattice of melanin rods with air between
// them, some ten rows deep. Seen from above it is a stack: a layer rich in
// melanin, a layer rich in air, and again. All four zones are built the same,
// but for the distance from row to row.

void main() {
    if (iStep > 0) {
        fragColor = texelFetch(table_, ivec2(fragCoord), 0);
        return;
    }
    float cosine = max(fragCoord.x / iResolution.x, 0.02);
    int zone = int(fragCoord.y);
    float period = (zone == 0 ? dark : zone == 1 ? blue : zone == 2 ? bronze : green) * swollen;
    int rows_ = zone == 2 ? max(rows / 2, 1) : rows;
    vec3 c = vec3(0.0);
    float white = 0.0;
    for (int i = 0; i < 40; i++) {
        float wave = 384.0 + 8.0 * float(i);
        // Melanin soaks up more of the short waves.
        float soaks = 0.055 * exp(-(wave - 400.0) / 230.0);
        float r = 0.0;
        for (int k = -1; k <= 1; k++) {
            float d = period * (1.0 + 0.03 * float(k));
            r += stack(wave, cosine, vec2(1.80, soaks), 0.52 * d, vec2(1.38, 0.3 * soaks), 0.48 * d, rows_, vec2(1.56, 0.06)) / 3.0;
        }
        c += r * colourOf(wave) / 40.0;
        white += lobe(wave, 560.0, 46.0, 42.0) / 40.0;
    }
    fragColor = vec4(c / white, 1.0);
}
