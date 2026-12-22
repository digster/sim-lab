// Light off a surface with fine parallel grooves.
//
// Each groove sends light every way. Two neighbours agree, and strengthen
// each other, only where the light by way of one has gone a whole number of
// wavelengths further than by way of the other: d * s = m * wavelength, with d
// from groove to groove and s how far the light's way in and way out lean
// across the grooves together. Every direction so belongs to one wavelength of
// each order m, and that is a rainbow.

/** How strong each order is: grooves pressed for one colour put most of it into the first. */
float strength(int m) {
    return m == 1 ? 1.0 : m == 2 ? 0.45 : m == 3 ? 0.25 : 0.15;
}
/** A lamp's own spectrum: 0 daylight, 1 a fluorescent tube, 2 a sodium street light, 3 a red laser. Light at a wavelength. */
float lampAt(int lampKind, float l) {
    if (lampKind == 0) return smoothstep(380.0, 420.0, l) * smoothstep(720.0, 690.0, l);
    if (lampKind == 1) return 3.4 * (0.7 * exp(-pow((l - 436.0) / 7.0, 2.0)) + 1.0 * exp(-pow((l - 545.0) / 7.0, 2.0)) + 0.9 * exp(-pow((l - 611.0) / 7.0, 2.0)) + 0.25 * exp(-pow((l - 490.0) / 8.0, 2.0))) + 0.05;
    if (lampKind == 2) return 6.0 * exp(-pow((l - 589.0) / 7.0, 2.0));
    return 9.0 * exp(-pow((l - 640.0) / 7.0, 2.0));
}
/** The lamp's light as the eye sees it, unspread. */
vec3 lampColour(int lampKind) {
    return lampKind == 0 ? vec3(1.0, 0.97, 0.92) : lampKind == 1 ? vec3(0.95, 1.0, 0.9) : lampKind == 2 ? vec3(1.0, 0.55, 0.05) : vec3(1.0, 0.05, 0.03);
}
/**
 * What a lamp in direction `l` sends towards `v` off grooves `d` nanometres apart
 * that run along `t` on a surface facing `n`. `spread`: how unevenly they lie.
 */
vec3 grating(vec3 l, vec3 v, vec3 n, vec3 t, float d, float spread, int lampKind) {
    if (dot(l, n) <= 0.0 || dot(v, n) <= 0.0) return vec3(0.0);
    vec3 h = l + v;
    // Along the grooves there is nothing to agree about: there it must be a mirror.
    float along = dot(h, t) / spread;
    float mirror = exp(-0.5 * along * along);
    if (mirror < 0.002) return vec3(0.0);
    float s = abs(dot(h, normalize(cross(n, t))));
    vec3 c = vec3(0.0);
    for (int m = 1; m <= 8; m++) {
        float wave = d * s / float(m);
        if (wave > 720.0) continue;
        if (wave < 380.0) break;
        c += colourOf(wave) * lampAt(lampKind, wave) * strength(m);
    }
    return shown(c) * mirror * dot(l, n);
}
