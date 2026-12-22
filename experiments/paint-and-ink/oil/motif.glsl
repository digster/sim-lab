// What the painter looks at: a field of ripe wheat under a restless sky. Not
// a picture but two questions a brush can ask of any place: which paints to
// take, and which way to go.

const float WIDE = 1.6;
const float MANY = 8.0;   // brushes at work at once
const int LASTS = 16;     // steps a stroke takes

float ridge(float x) {
    return 0.40 + 0.055 * sin(3.1 * x + 0.6) + 0.03 * sin(7.3 * x + 2.0);
}
/** Height of the cypress on the left at a place, as a share of its width: 1 in its middle, 0 at its rim. */
float cypress(vec2 p) {
    float y = (p.y - 0.10) / 0.72;
    if (y < 0.0 || y > 1.0) return 0.0;
    float w = 0.075 * sqrt(1.0 - y) * (0.6 + 0.4 * smoothstep(0.0, 0.25, y)) * (1.0 + 0.18 * sin(26.0 * y));
    return clamp(1.0 - abs(p.x - 0.27 - 0.02 * sin(6.0 * y)) / w, 0.0, 1.0);
}
const vec3 EDDIES[4] = vec3[4](vec3(0.66, 0.74, 0.15), vec3(1.02, 0.64, 0.10), vec3(1.33, 0.80, 0.13), vec3(0.42, 0.93, 0.08));

/** Cobalt blue, red, yellow, white. */
vec4 wanted(vec2 p) {
    if (cypress(p) > 0.0) return cypress(p) > 0.45 ? vec4(0.66, 0.26, 0.24, 0.0) : vec4(0.50, 0.12, 0.48, 0.02);
    float h = ridge(p.x);
    if (p.y < h - 0.13) {
        // Wheat: gold, orange in the furrows, pale at the ears.
        float rows = sin(34.0 * (p.x - 0.8) / (0.55 - p.y) * 0.35 + 3.0 * smoothNoise(p * 9.0));
        float t = smoothNoise(p * 14.0 + 5.0);
        vec4 c = mix(vec4(0.0, 0.10, 0.90, 0.10), vec4(0.02, 0.30, 0.70, 0.05), 0.5 + 0.5 * rows);
        return mix(c, vec4(0.05, 0.02, 0.55, 0.45), 0.6 * t * t);
    }
    if (p.y < h - 0.055) return mix(vec4(0.20, 0.0, 0.62, 0.20), vec4(0.34, 0.04, 0.48, 0.12), smoothNoise(p * 16.0));
    if (p.y < h) return mix(vec4(0.62, 0.10, 0.02, 0.26), vec4(0.45, 0.03, 0.10, 0.42), smoothNoise(p * 12.0));
    // Sky: deep above, pale along the hills, and lighter bands round every eddy.
    vec2 sun = p - vec2(1.33, 0.80);
    float r = length(sun);
    if (r < 0.062) return vec4(0.0, 0.05, 0.75, 0.25);
    float band = 0.0;
    for (int i = 0; i < 4; i++) {
        float d = distance(p, EDDIES[i].xy) / EDDIES[i].z;
        band = max(band, exp(-0.9 * d * d) * (0.5 + 0.5 * cos(11.0 * d)));
    }
    float pale = clamp(0.10 + 0.55 * exp(-(p.y - h) * 6.0) + 0.75 * band + 0.18 * (smoothNoise(p * 11.0) - 0.5), 0.0, 1.0);
    vec4 c = mix(vec4(0.84, 0.07, 0.0, 0.09), vec4(0.16, 0.0, 0.05, 0.79), pale);
    // Round the sun rings of yellow and green-white.
    float glow = exp(-r * r / 0.026);
    return mix(c, mix(vec4(0.03, 0.0, 0.52, 0.45), vec4(0.10, 0.0, 0.24, 0.66), 0.5 + 0.5 * cos(62.0 * r)), glow);
}
vec2 going(vec2 p) {
    if (cypress(p) > 0.0) return normalize(vec2(0.35 * sin(30.0 * p.y + 20.0 * p.x), 1.0));
    float h = ridge(p.x);
    if (p.y < h - 0.13) return normalize(vec2(0.45 * (p.x - 0.8) + 0.25 * sin(9.0 * p.x), 0.8));
    if (p.y < h + 0.01) return normalize(vec2(1.0, 0.055 * 3.1 * cos(3.1 * p.x + 0.6) + 0.21 * cos(7.3 * p.x + 2.0)));
    vec2 v = vec2(1.0, 0.25 * sin(5.0 * p.x + 3.0 * p.y));
    for (int i = 0; i < 4; i++) {
        vec2 d = p - EDDIES[i].xy;
        float l = dot(d, d) / (EDDIES[i].z * EDDIES[i].z);
        v += (i % 2 == 0 ? 1.0 : -1.0) * 5.0 * vec2(-d.y, d.x) / EDDIES[i].z * exp(-0.5 * l);
    }
    return normalize(v);
}
