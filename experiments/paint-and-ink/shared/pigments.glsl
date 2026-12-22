// Pigments, by what they do to light: how much a layer soaks up (K) and how
// much it scatters back (S), for red, green and blue. The numbers are those
// of Curtis, Anderson, Seims, Fleischer and Salesin ("Computer-Generated
// Watercolor", 1997), worked out from swatches over white and over black.
// Cobalt blue and those below it are this file's own estimates; the last three
// are for thick paint, set so that a layer nothing shows through has the hue on the tube.
//
// Kubelka and Munk (1931) turned them into colours: what a layer of a given
// thickness reflects, and what it lets through to be reflected below. That is
// why a glaze of yellow over blue is green, and a mean of the two colours grey.

struct Pigment {
    vec3 K;
    vec3 S;
    float heavy;    // how quickly it settles
    float stains;   // how hard it is to lift again
    float grain;    // how much it prefers the hollows of the paper
};
Pigment pigmentOf(int n) {
    if (n == 0) return Pigment(vec3(0.86, 0.86, 0.06), vec3(0.005, 0.005, 0.09), 0.5, 3.1, 0.91);  // French ultramarine
    if (n == 1) return Pigment(vec3(0.22, 1.47, 0.57), vec3(0.05, 0.003, 0.03), 0.4, 5.5, 0.35);   // quinacridone rose
    if (n == 2) return Pigment(vec3(0.06, 0.21, 1.78), vec3(0.50, 0.88, 0.009), 0.6, 1.0, 0.08);   // Hansa yellow
    if (n == 3) return Pigment(vec3(0.74, 1.54, 2.10), vec3(0.09, 0.09, 0.004), 0.9, 9.3, 0.90);   // burnt umber
    if (n == 4) return Pigment(vec3(1.55, 0.47, 0.63), vec3(0.01, 0.05, 0.035), 0.4, 1.0, 0.12);   // phthalo green
    if (n == 5) return Pigment(vec3(1.22, 0.50, 0.10), vec3(0.06, 0.13, 0.30), 0.7, 3.1, 0.80);    // cobalt blue
    if (n == 6) return Pigment(vec3(0.14, 1.08, 1.68), vec3(0.77, 0.015, 0.018), 0.6, 1.0, 0.55);  // cadmium red
    if (n == 7) return Pigment(vec3(0.003, 0.003, 0.004), vec3(1.6, 1.6, 1.58), 0.9, 2.0, 0.2);    // titanium white
    if (n == 8) return Pigment(vec3(0.004, 0.07, 1.30), vec3(1.30, 1.15, 0.05), 0.7, 1.5, 0.2);    // cadmium yellow
    return Pigment(vec3(0.02, 0.95, 1.30), vec3(0.95, 0.12, 0.05), 0.7, 1.5, 0.3);                 // cadmium red, thick
}
/** The four pigments of a palette, one for each channel of a buffer. */
int onPalette(int which, int channel) {
    if (which == 0) return channel == 0 ? 5 : channel == 1 ? 1 : channel == 2 ? 2 : 3; // a landscape's
    if (which == 1) return channel == 0 ? 4 : channel == 1 ? 6 : channel == 2 ? 2 : 0; // bright
    if (which == 2) return channel == 0 ? 0 : channel == 1 ? 6 : channel == 2 ? 2 : 7; // with white
    return channel == 0 ? 5 : channel == 1 ? 9 : channel == 2 ? 8 : 7;                 // oils
}
/** Light from a layer of so much absorption and scattering in all, over a ground. */
vec3 over(vec3 K, vec3 S, vec3 ground) {
    S = max(S, 1e-4);
    vec3 a = (S + K) / S;
    vec3 b = sqrt(max(a * a - 1.0, 1e-8));
    vec3 x = min(b * S, 12.0);
    vec3 sh = sinh(x);
    vec3 c = a * sh + b * cosh(x);
    vec3 R = sh / c;
    vec3 T = b / c;
    return R + T * T * ground / max(1.0 - R * ground, 1e-3);
}
/** The same for four amounts of a palette's pigments, mixed in one layer. */
vec3 mixed(int which, vec4 amounts, vec3 ground) {
    vec3 K = vec3(0.0);
    vec3 S = vec3(0.0);
    for (int i = 0; i < 4; i++) {
        Pigment p = pigmentOf(onPalette(which, i));
        K += p.K * amounts[i];
        S += p.S * amounts[i];
    }
    return over(K, S, ground);
}
