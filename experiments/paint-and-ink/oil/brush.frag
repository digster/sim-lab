// Nine brushes, one to a column of three texels: from where to where it goes in
// this step; how wide it is, how far it presses, whether it is new to the
// canvas (then it is dipped); and what it was dipped in.
//
// The first eight paint by themselves, as Hertzmann's painter does (1998):
// first the large forms with a broad brush, then smaller strokes over them
// where there is more to see. The ninth is yours.

void main() {
    int slot = int(fragCoord.x);
    int row = int(fragCoord.y);
    vec4 move = vec4(-9.0);
    vec4 kind = vec4(0.0);
    vec4 dip = vec4(0.0);
    if (slot == 8) {
        vec4 at = texelFetch(hand, ivec2(0), 0);
        if (at.x > -50.0) {
            float down = texelFetch(hand, ivec2(1, 0), 0).x;
            move = vec4(at.zw, at.xy);
            kind = vec4(size / 100.0, tool == 2 ? -1.0 : pressure, down < 1.5 ? 1.0 : 0.0, 0.0);
            dip = tool > 0 ? vec4(0.0) : load * (colour == 0 ? vec4(1.0, 0.0, 0.0, 0.0) : colour == 1 ? vec4(0.0, 1.0, 0.0, 0.0) : colour == 2 ? vec4(0.0, 0.0, 1.0, 0.0) : colour == 3 ? vec4(0.0, 0.0, 0.0, 1.0) : vec4(0.75, 0.0, 0.25, 0.0));
        }
    } else if (start == 0) {
        // One stroke after the other, each brush a little out of step with the rest.
        int now = iStep + slot * LASTS / 8;
        int n = now / LASTS;
        int t = now % LASTS;
        // Broad for the first strokes, then finer.
        int layer = n < 34 ? 0 : n < 120 ? 1 : n < 330 ? 2 : 3;
        if (layer < 3) {
            ivec2 id = ivec2(n, slot);
            vec2 p = vec2(chance(id) * WIDE, chance(id + 1000));
            if (layer == 2) {
                // Small strokes go where neighbouring places differ.
                for (int k = 1; k < 5; k++) {
                    vec2 q = vec2(chance(id + 2000 * k) * WIDE, chance(id + 2000 * k + 1000));
                    if (length(wanted(q + 0.02) - wanted(q - 0.02)) > length(wanted(p + 0.02) - wanted(p - 0.02))) p = q;
                }
            }
            float w = layer == 0 ? 0.048 : layer == 1 ? 0.022 : 0.0115;
            float along = (layer == 0 ? 5.0 : layer == 1 ? 6.5 : 8.0) * w / float(LASTS);
            vec4 c = wanted(p);
            // Follow the flow from there; stop where the subject changes.
            vec2 a = p;
            bool on = true;
            for (int k = 0; k < t; k++) {
                a = p;
                p += going(p) * along;
                if (length(wanted(p) - c) > 0.75) on = false;
            }
            float shake = 0.85 + 0.3 * chance(id + 500);
            if (on && t > 0) {
                move = vec4(a, p);
                kind = vec4(w * (t < 3 ? 0.7 + 0.1 * float(t) : 1.0), 0.75, t == 1 ? 1.0 : 0.0, 0.0);
                dip = c * shake * (layer == 0 ? 0.7 : 1.0);
            }
        }
    }
    fragColor = row == 0 ? move : row == 1 ? kind : dip;
}
