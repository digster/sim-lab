// The Markus-Lyapunov fractal (Mario Markus, 1990): the logistic map
// x → r x (1 − x), but with r switching between two values, a and b, in a
// fixed sequence such as "AB" (a, b, a, b, …). Each pixel is a pair (a, b);
// iterate, and measure the Lyapunov exponent
//
//     λ = (1/N) Σ log |rₙ (1 − 2 xₙ)|,
//
// the average rate at which nearby orbits pull together (λ < 0: the orbit
// settles into a cycle) or fly apart (λ > 0: chaos). Stable regions are
// drawn gold, brighter the more strongly they attract; chaotic ones dark
// blue; the boundary between them is the fractal.

void main() {
    vec2 ab = planePoint(fragCoord);
    // The sequence as a bit mask (bit i set: the i-th letter is B) and a length.
    int len = 2;
    int mask = 2; // AB
    if (sequence == 1) { len = 5; mask = (1 << 2) | (1 << 4); }   // AABAB
    if (sequence == 2) { len = 12; mask = 63; }                    // BBBBBBAAAAAA
    if (sequence == 3) { len = 5; mask = (1 << 1) | (1 << 2) | (1 << 4); } // ABBAB

    vec3 background = vec3(0.02, 0.02, 0.03);
    if (ab.x <= 0.0 || ab.y <= 0.0 || ab.x > 4.0 || ab.y > 4.0) {
        fragColor = vec4(background, 1.0);
        return;
    }
    float x = 0.5;
    float sum = 0.0;
    int n = 0;
    int k = 0;
    for (int i = 0; i < 4096; i++) {
        if (i >= warmup + iterations) break;
        float r = ((mask >> k) & 1) == 1 ? ab.y : ab.x;
        k = k + 1 == len ? 0 : k + 1;
        if (i >= warmup) {
            sum += log(max(abs(r * (1.0 - 2.0 * x)), 1e-12));
            n++;
        }
        x = r * x * (1.0 - x);
    }
    float lyap = sum / float(max(n, 1));

    vec3 c;
    if (lyap < 0.0) {
        // Stable: brown to gold as λ grows more negative, so the lines
        // where it plunges (superstable cycles) stand out bright.
        float t = 1.0 - exp(lyap * 0.7);
        c = mix(vec3(0.16, 0.08, 0.02), vec3(1.0, 0.84, 0.4), t);
    } else {
        // Chaotic: dark blue, fading to black as λ grows.
        c = mix(vec3(0.05, 0.12, 0.35), background, 1.0 - exp(-lyap * 2.0));
    }
    fragColor = vec4(c, 1.0);
}
