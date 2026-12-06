// The orbits pass: for this pixel's column, the parameter r = its plane x;
// for its row, a band of x values. Each step, start from a random x (a
// different one each step), iterate the map 200 times to forget the start,
// then 200 more, counting how many land in this pixel's band, and adding up
// log |f'(x)| for the Lyapunov exponent. Added to what the buffer already
// holds, so the picture sharpens the longer it runs.
//
// Channels: hits, iterates counted, Σ log|f'|, its count.

float hash(vec2 p, float n) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973) + n * 0.618034);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}

// The map and its slope. 0: logistic, r x (1 − x). 1: sine, (r / 4) sin(π x).
float step(float x, float r) {
    return map == 1 ? 0.25 * r * sin(3.14159265 * x) : r * x * (1.0 - x);
}

float slope(float x, float r) {
    return map == 1 ? 0.25 * r * 3.14159265 * cos(3.14159265 * x) : r * (1.0 - 2.0 * x);
}

void main() {
    vec4 last = iStep == 0 ? vec4(0.0) : texelFetch(orbits, ivec2(fragCoord), 0);
    vec2 p = planePoint(fragCoord);
    float r = p.x;
    float half = 0.5 * planeHeight / iResolution.y;
    float low = p.y - half;
    float high = p.y + half;

    float x = 0.001 + 0.998 * hash(fragCoord, float(iStep));
    bool escaped = r <= 0.0 || r > 4.0;
    for (int i = 0; i < 200 && !escaped; i++) {
        x = step(x, r);
        escaped = abs(x) > 2.0;
    }
    float hits = 0.0;
    float lyap = 0.0;
    for (int i = 0; i < 200 && !escaped; i++) {
        x = step(x, r);
        hits += (x >= low && x < high) ? 1.0 : 0.0;
        lyap += log(max(abs(slope(x, r)), 1e-12));
        escaped = abs(x) > 2.0;
    }
    fragColor = escaped ? last : last + vec4(hits, 200.0, lyap, 200.0);
}
