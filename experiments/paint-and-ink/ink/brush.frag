// What the brushes do in this step, worked out once for all places: up to three
// at work, two that paint by themselves and yours. A brush takes a column of
// three texels: from where to where it moves; how wide it is, its water, the
// share of its load it leaves behind, how much darker it is on one side; and
// its two inks.
//
// What is painted by itself: strokes, each a bend from a to c by way of b.
// `swell` says how the brush is pressed: 0 evenly, 1 to a point at both ends,
// 2 from a full belly to a point.

struct Stroke {
    int from;
    int steps;
    vec2 a;
    vec2 b;
    vec2 c;
    float wide;
    int swell;
    float ink;
    float red;
    float wet;
    float side;
};
Stroke none() {
    return Stroke(-1, 0, vec2(0.0), vec2(0.0), vec2(0.0), 0.0, 0, 0.0, 0.0, 0.0, 0.0);
}
Stroke strokeOf(int n) {
    if (start == 0) {
        // Bamboo: two stems from the foot up, joint by joint; twigs; leaves; a seal.
        if (n < 5) {
            float y = -0.03 + 0.215 * float(n);
            float x = 0.50 + 0.022 * float(n) + 0.004 * float(n * n);
            return Stroke(n * 46, 40, vec2(x, y + 0.012), vec2(x + 0.009, y + 0.1), vec2(x + 0.02, y + 0.200), 0.030 - 0.0025 * float(n), 0, 0.30, 0.0, 0.42, 0.85);
        }
        if (n < 9) {
            float y = -0.02 + 0.235 * float(n - 5);
            float x = 0.74 - 0.018 * float(n - 5);
            return Stroke(250 + (n - 5) * 36, 30, vec2(x, y + 0.012), vec2(x - 0.006, y + 0.11), vec2(x - 0.018, y + 0.218), 0.016 - 0.0015 * float(n - 5), 0, 0.13, 0.0, 0.42, 0.7);
        }
        if (n < 13) {
            // The joints, short and black.
            int k = n - 9;
            float y = 0.187 + 0.215 * float(k);
            float x = 0.522 + 0.022 * float(k) + 0.004 * float(k * k);
            return Stroke(420 + k * 14, 12, vec2(x - 0.036, y + 0.005), vec2(x, y - 0.012), vec2(x + 0.036, y + 0.005), 0.006, 1, 0.95, 0.0, 0.25, 0.0);
        }
        if (n < 16) {
            int k = n - 13;
            vec2 a = k == 0 ? vec2(0.585, 0.62) : k == 1 ? vec2(0.555, 0.40) : vec2(0.70, 0.68);
            vec2 c = k == 0 ? vec2(0.86, 0.80) : k == 1 ? vec2(0.29, 0.585) : vec2(0.99, 0.60);
            return Stroke(490 + k * 30, 28, a, 0.5 * (a + c) + vec2(0.0, 0.03), c, 0.0055, 2, 0.6, 0.0, 0.25, 0.0);
        }
        if (n < 34) {
            // Leaves hang in threes and fours, like the character for "a few".
            int k = n - 16;
            int g = k / 3;
            vec2 at = g == 0 ? vec2(0.86, 0.80) : g == 1 ? vec2(0.29, 0.585) : g == 2 ? vec2(0.99, 0.60) : g == 3 ? vec2(0.72, 0.725) : g == 4 ? vec2(0.41, 0.51) : vec2(0.62, 0.98);
            float turn = -1.571 + (float(k % 3) - 1.0) * 0.62 + (chance(ivec2(k, 5)) - 0.5) * 0.35 + (g == 1 || g == 4 ? -0.3 : 0.25);
            float l = 0.19 + 0.09 * chance(ivec2(k, 9));
            vec2 d = vec2(cos(turn), sin(turn));
            float dark = g == 2 || g == 5 ? 0.22 : 0.85;
            return Stroke(590 + k * 26, 24, at, at + d * l * 0.5 + 0.012 * vec2(-d.y, d.x), at + d * l, 0.021, 2, dark, 0.0, 0.34, 0.25);
        }
        if (n < 38) {
            // The seal, in vermilion.
            float y = 0.115 + 0.019 * float(n - 34);
            return Stroke(1080 + (n - 34) * 14, 14, vec2(0.215, y), vec2(0.245, y), vec2(0.275, y), 0.0115, 0, 0.0, 0.9, 0.12, 0.0);
        }
        return none();
    }
    if (start == 1) {
        // Drops: little water to much, from left to right; pale to dark, from below upwards.
        if (n < 12) {
            vec2 at = vec2(0.2 + 0.4 * float(n % 4), 0.2 + 0.3 * float(n / 4));
            float wet = 0.25 + 0.6 * float(n % 4);
            return Stroke(n * 20, 30, at, at, at + 0.001, 0.035, 0, 0.06 + 0.42 * float(n / 4), 0.0, wet, 0.0);
        }
        return none();
    }
    if (start == 2 && n == 0) return Stroke(0, 260, vec2(0.0), vec2(0.0), vec2(0.0), 0.055, 3, 0.75, 0.0, 0.34, 0.5);
    return none();
}
vec2 bend(Stroke s, float t) {
    if (s.swell == 3) {
        // One circle in one breath.
        float a = -2.0 - 6.1 * t;
        return vec2(0.8, 0.5) + vec2(0.33, 0.32) * vec2(cos(a), sin(a)) * (1.0 + 0.05 * t);
    }
    return mix(mix(s.a, s.b, t), mix(s.b, s.c, t), t);
}
float pressed(Stroke s, float t) {
    if (s.swell == 1) return 0.35 + 0.65 * sin(3.1416 * t);
    if (s.swell == 2) return mix(0.35, 1.0, smoothstep(0.0, 0.3, t)) * (1.0 - 0.93 * smoothstep(0.3, 1.0, t));
    if (s.swell == 3) return 0.75 + 0.35 * sin(9.0 * t + 1.0) * (1.0 - t);
    return 1.0 + 0.25 * smoothstep(0.12, 0.0, t) + 0.25 * smoothstep(0.88, 1.0, t);
}
void main() {
    int slot = int(fragCoord.x);
    int row = int(fragCoord.y);
    vec4 move = vec4(-9.0);
    vec4 kind = vec4(0.0);
    vec4 inks = vec4(0.0);
    if (slot == 2) {
        vec4 at = texelFetch(hand, ivec2(0), 0);
        if (at.x > -50.0) {
            move = vec4(at.zw, at.xy);
            float l = distance(at.xy, at.zw);
            // The faster it goes, the thinner it draws.
            float w = size / 100.0 * mix(1.0, 0.45, smoothstep(0.0, 0.03, l));
            kind = vec4(w, wetness, clamp(l / (1.6 * w) + 0.02, 0.0, 1.0), 0.3);
            inks = colour == 0 ? vec4(load, 0.0, 0.0, 0.0) : colour == 1 ? vec4(0.0, load, 0.0, 0.0) : vec4(0.0);
        }
    } else {
        int found = 0;
        for (int n = 0; n < 38; n++) {
            Stroke s = strokeOf(n);
            if (s.steps == 0 || iStep < s.from || iStep >= s.from + s.steps) continue;
            if (found++ != slot) continue;
            float t = float(iStep - s.from) / float(s.steps);
            move = vec4(bend(s, t), bend(s, t + 1.0 / float(s.steps)));
            float w = s.wide * pressed(s, t);
            float l = distance(move.xy, move.zw);
            // A drop is let fall over as many steps as it lasts; a stroke passes over.
            float share = start == 1 ? 1.0 / float(s.steps) : clamp(l / (1.6 * w), 0.0, 1.0);
            // A brush runs dry.
            float left = s.swell == 3 ? 1.0 - 0.85 * t : 1.0;
            kind = vec4(w, s.wet * left, share, s.side);
            inks = vec4(s.ink, s.red, 0.0, 0.0);
        }
    }
    fragColor = row == 0 ? move : row == 1 ? kind : inks;
}
