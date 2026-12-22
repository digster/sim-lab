// Light off a stack of thin layers: at every boundary a little is thrown back,
// and all those little waves add up, or cancel, by how far each has come.
//
// Worked out exactly, all echoes between the layers included, with a matrix
// for every layer (Abelès, 1950). Refractive indices are complex: the second
// part is how much a layer soaks up.

vec2 mul(vec2 a, vec2 b) {
    return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
}
vec2 over(vec2 a, vec2 b) {
    return vec2(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / dot(b, b);
}
vec2 root(vec2 a) {
    float r = length(a);
    vec2 s = vec2(sqrt(max(0.5 * (r + a.x), 0.0)), sqrt(max(0.5 * (r - a.x), 0.0)));
    return a.y < 0.0 ? vec2(s.x, -s.y) : s;
}
/** A layer's matrix times what lies below it. A state is (field, its partner), both complex: x, y and z, w. */
vec4 through(vec4 below, vec2 n, float thick, float wave, vec2 sine2, bool flat_) {
    // Inside, the wave is steeper: n * cos, from Snell.
    vec2 steep = root(mul(n, n) - sine2);
    vec2 eta = flat_ ? over(mul(n, n), steep) : steep;
    vec2 phase = 6.2831853 * thick / wave * steep;
    // Cosine and sine of a complex angle.
    float up = exp(min(phase.y, 20.0));
    float down = 1.0 / up;
    vec2 c = vec2(cos(phase.x) * 0.5 * (up + down), -sin(phase.x) * 0.5 * (up - down));
    vec2 s = vec2(sin(phase.x) * 0.5 * (up + down), cos(phase.x) * 0.5 * (up - down));
    // Minus i times the sine: with this sign a layer soaks light up; with the other it would make some.
    vec2 is = vec2(s.y, -s.x);
    vec2 field = mul(c, below.xy) + mul(over(is, eta), below.zw);
    vec2 partner = mul(mul(is, eta), below.xy) + mul(c, below.zw);
    return vec4(field, partner);
}
/** What part of light of one wavelength comes back, from the state at the top. `cosine`: how steeply it comes in, from air. */
float back(vec4 top, float cosine, bool flat_) {
    float eta = flat_ ? 1.0 / cosine : cosine;
    vec2 a = eta * top.xy;
    vec2 r = over(a - top.zw, a + top.zw);
    return dot(r, r);
}
/**
 * `pairs` times two layers, one of index `na` and `da` nanometres thick, one of
 * `nb` and `db`, on a ground of index `ground`: how much light of a wavelength they
 * send back, both polarisations averaged.
 */
float stack(float wave, float cosine, vec2 na, float da, vec2 nb, float db, int pairs, vec2 ground) {
    vec2 sine2 = vec2(1.0 - cosine * cosine, 0.0);
    float sum = 0.0;
    for (int k = 0; k < 2; k++) {
        bool flat_ = k == 1;
        vec2 steep = root(mul(ground, ground) - sine2);
        vec4 state = vec4(1.0, 0.0, flat_ ? over(mul(ground, ground), steep) : steep);
        for (int i = 0; i < pairs; i++) {
            state = through(state, nb, db, wave, sine2, flat_);
            state = through(state, na, da, wave, sine2, flat_);
        }
        sum += 0.5 * back(state, cosine, flat_);
    }
    return sum;
}
