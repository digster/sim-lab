// What the brushes do in this step, worked out once for all places: up to three
// of them at work, two that paint by themselves and yours. A brush takes a
// column of three texels: from where to where it moves; the four paints on it;
// its width, its water, and the share of its load it leaves behind.
//
// What is painted by itself is a handful of strokes, each a bend from a to c by
// way of b, over so many steps.

struct Stroke {
    int from;
    int steps;
    vec2 a;
    vec2 b;
    vec2 c;
    float wide;
    vec4 paint;
    float water;
};
/** Places are in heights of the sheet, from its lower left corner; `r` is its width over its height. */
Stroke strokeOf(int n, float r) {
    if (start == 0) {
        // A small landscape: a wet sky and a sun let into it, hills one behind the other, fields, a tree with its shade dropped in while damp.
        if (n == 0) return Stroke(0, 80, vec2(-0.05 * r, 0.95), vec2(0.5 * r, 0.97), vec2(1.05 * r, 0.93), 0.085, vec4(0.13, 0.0, 0.0, 0.0), 1.1);
        if (n == 1) return Stroke(70, 80, vec2(1.05 * r, 0.82), vec2(0.5 * r, 0.86), vec2(-0.05 * r, 0.83), 0.085, vec4(0.085, 0.006, 0.0, 0.0), 1.1);
        if (n == 2) return Stroke(140, 80, vec2(-0.05 * r, 0.71), vec2(0.5 * r, 0.74), vec2(1.05 * r, 0.7), 0.085, vec4(0.03, 0.03, 0.012, 0.0), 1.1);
        if (n == 3) return Stroke(215, 26, vec2(0.7 * r, 0.745), vec2(0.712 * r, 0.752), vec2(0.724 * r, 0.745), 0.036, vec4(0.0, 0.045, 0.3, 0.0), 0.7);
        if (n == 4) return Stroke(760, 110, vec2(-0.05 * r, 0.47), vec2(0.25 * r, 0.7), vec2(0.7 * r, 0.42), 0.085, vec4(0.12, 0.055, 0.0, 0.02), 0.8);
        if (n == 5) return Stroke(830, 110, vec2(1.05 * r, 0.53), vec2(0.8 * r, 0.6), vec2(0.3 * r, 0.4), 0.075, vec4(0.13, 0.025, 0.045, 0.025), 0.8);
        if (n == 6) return Stroke(1330, 110, vec2(-0.05 * r, 0.38), vec2(0.5 * r, 0.46), vec2(1.05 * r, 0.4), 0.075, vec4(0.1, 0.01, 0.15, 0.01), 0.9);
        if (n == 7) return Stroke(1420, 110, vec2(1.05 * r, 0.27), vec2(0.5 * r, 0.33), vec2(-0.05 * r, 0.27), 0.08, vec4(0.09, 0.0, 0.24, 0.02), 0.9);
        if (n == 8) return Stroke(1520, 110, vec2(-0.05 * r, 0.13), vec2(0.5 * r, 0.2), vec2(1.05 * r, 0.13), 0.08, vec4(0.12, 0.0, 0.24, 0.05), 0.9);
        if (n == 9) return Stroke(1620, 100, vec2(1.05 * r, 0.02), vec2(0.5 * r, 0.06), vec2(-0.05 * r, 0.02), 0.06, vec4(0.16, 0.0, 0.22, 0.12), 0.9);
        if (n == 10) return Stroke(2200, 60, vec2(0.235 * r, 0.18), vec2(0.232 * r, 0.36), vec2(0.245 * r, 0.55), 0.011, vec4(0.14, 0.02, 0.0, 0.55), 0.5);
        if (n == 11) return Stroke(2260, 60, vec2(0.155 * r, 0.585), vec2(0.215 * r, 0.625), vec2(0.275 * r, 0.585), 0.07, vec4(0.17, 0.0, 0.26, 0.05), 1.0);
        if (n == 12) return Stroke(2310, 60, vec2(0.195 * r, 0.69), vec2(0.24 * r, 0.72), vec2(0.29 * r, 0.685), 0.058, vec4(0.18, 0.0, 0.27, 0.05), 1.0);
        if (n == 13) return Stroke(2375, 60, vec2(0.165 * r, 0.55), vec2(0.23 * r, 0.545), vec2(0.295 * r, 0.56), 0.03, vec4(0.4, 0.02, 0.06, 0.16), 0.6);
        if (n == 14) return Stroke(2470, 50, vec2(0.33 * r, 0.17), vec2(0.6 * r, 0.19), vec2(0.9 * r, 0.155), 0.018, vec4(0.18, 0.0, 0.16, 0.22), 0.14);
        if (n == 15) return Stroke(2520, 60, vec2(0.86 * r, 0.36), vec2(0.863 * r, 0.43), vec2(0.86 * r, 0.5), 0.022, vec4(0.22, 0.0, 0.2, 0.1), 0.8);
        if (n == 16) return Stroke(2560, 60, vec2(0.925 * r, 0.355), vec2(0.927 * r, 0.4), vec2(0.925 * r, 0.45), 0.018, vec4(0.22, 0.0, 0.2, 0.1), 0.8);
        return Stroke(-1, 0, vec2(0.0), vec2(0.0), vec2(0.0), 0.0, vec4(0.0), 0.0);
    }
    if (start == 1) {
        // Swatches: each paint in a wash, then clean water let into the damp middle, then dry strokes.
        if (n < 4) {
            float x = (0.14 + 0.24 * float(n)) * r;
            vec4 p = vec4(n == 0 ? 0.3 : 0.0, n == 1 ? 0.3 : 0.0, n == 2 ? 0.35 : 0.0, n == 3 ? 0.3 : 0.0);
            return Stroke(n * 60, 110, vec2(x, 0.9), vec2(x + 0.02, 0.75), vec2(x, 0.57), 0.1, p, 1.1);
        }
        if (n < 8) {
            float x = (0.14 + 0.24 * float(n - 4)) * r;
            return Stroke(330 + (n - 4) * 60, 24, vec2(x, 0.7), vec2(x + 0.01, 0.71), vec2(x + 0.02, 0.7), 0.03, vec4(0.0), 1.6);
        }
        if (n < 12) {
            int k = n - 8;
            vec4 p = vec4(k == 0 ? 0.6 : 0.0, k == 1 ? 0.6 : 0.0, k == 2 ? 0.6 : 0.0, k == 3 ? 0.6 : 0.0);
            return Stroke(1000 + k * 60, 80, vec2(0.04 * r, 0.36 - 0.09 * float(k)), vec2(0.5 * r, 0.4 - 0.09 * float(k)), vec2(0.96 * r, 0.36 - 0.09 * float(k)), 0.024, p, 0.14);
        }
        return Stroke(-1, 0, vec2(0.0), vec2(0.0), vec2(0.0), 0.0, vec4(0.0), 0.0);
    }
    return Stroke(-1, 0, vec2(0.0), vec2(0.0), vec2(0.0), 0.0, vec4(0.0), 0.0);
}
vec2 bend(Stroke s, float t) {
    return mix(mix(s.a, s.b, t), mix(s.b, s.c, t), t);
}
void main() {
    int slot = int(fragCoord.x);
    int row = int(fragCoord.y);
    if (row == 3) {
        // And, since they are the same everywhere too, what the palette's four pigments are like:
        // how heavy, how staining, how fond of hollows.
        for (int i = 0; i < 4; i++) {
            Pigment p = pigmentOf(onPalette(palette, i));
            fragColor[i] = slot == 0 ? p.heavy : slot == 1 ? p.stains : p.grain;
        }
        return;
    }
    vec4 move = vec4(-9.0);
    vec4 paint = vec4(0.0);
    vec4 kind = vec4(0.0);
    if (slot == 2) {
        vec4 at = texelFetch(hand, ivec2(0), 0);
        if (at.x > -50.0) {
            move = vec4(at.zw, at.xy);
            float w = size / 100.0;
            paint = colour == 4 ? vec4(0.0) : load * vec4(colour == 0, colour == 1, colour == 2, colour == 3);
            // A brush held still goes on giving, but slowly.
            kind = vec4(w, wetness, clamp(distance(at.xy, at.zw) / (1.6 * w) + 0.012, 0.0, 1.0), 1.0);
        }
    } else {
        int found = 0;
        for (int n = 0; n < 17; n++) {
            Stroke s = strokeOf(n, SHEET.x / SHEET.y);
            if (s.steps == 0 || iStep < s.from || iStep >= s.from + s.steps) continue;
            if (found++ != slot) continue;
            float t = float(iStep - s.from) / float(s.steps);
            move = vec4(bend(s, t), bend(s, t + 1.0 / float(s.steps)));
            paint = s.paint;
            float w = s.wide * (0.75 + 0.25 * sin(3.1416 * t));
            // The brush is over a place for as many steps as it takes to pass: the shares add up to about one.
            kind = vec4(w, s.water, clamp(distance(move.xy, move.zw) / (1.6 * w), 0.0, 1.0), 1.0);
        }
    }
    fragColor = row == 0 ? move : row == 1 ? paint : kind;
}
