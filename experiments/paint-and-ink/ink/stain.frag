// The inks: what is afloat of each (x, y), and what has caught in the fibres
// for good (z, w). Afloat, they go where the water goes: of what crosses from
// one place to another, in both directions, only the difference carries ink,
// as strong as it is in the place it comes from.

void main() {
    if (iStep == 0) {
        fragColor = vec4(0.0);
        return;
    }
    ivec2 p = ivec2(fragCoord);
    vec4 w = texelFetch(water, p, 0);
    vec4 f = texelFetch(fibres, p, 0);
    vec4 s = texelFetch(stain, p, 0);
    vec2 inks;
    float more;
    laid(p, f, inks, more);
    vec4 about[8];
    float any_ = w.x;
    for (int k = 0; k < 8; k++) {
        ivec2 q = p + (k < 4 ? lineWay(k) : diagonalWay(k - 4));
        about[k] = onSheet(q) ? texelFetch(water, q, 0) : vec4(0.0);
        any_ += about[k].x;
    }
    if (any_ == 0.0) {
        // Dry all round: what was afloat has caught.
        fragColor = vec4(inks, s.zw + s.xy);
        return;
    }
    vec4 l = linesFrom(p, w);
    vec4 d = diagonalsFrom(p, w);
    vec2 floats = s.xy;
    for (int k = 0; k < 8; k++) {
        int i = k % 4;
        bool line = k < 4;
        ivec2 q = p + (line ? lineWay(i) : diagonalWay(i));
        if (!onSheet(q)) continue;
        vec4 o = about[k];
        if (w.x < DRY && o.x < DRY) continue;
        float open = passes(f, w, texelFetch(fibres, q, 0), o, line ? 1.0 : 1.4142);
        if (open <= 0.0) continue;
        int back = (i + 2) % 4;
        float leaves = open * (line ? l[i] - linesFrom(q, o)[back] : d[i] - diagonalsFrom(q, o)[back]);
        if (leaves > 0.0) floats -= s.xy * min(leaves / max(w.x, DRY), 0.12);
        else floats += texelFetch(stain, q, 0).xy * min(-leaves / max(o.x, DRY), 0.12);
    }
    floats = max(floats, 0.0);
    // Soot catches in the fibres: slowly while there is water, at once when it is gone.
    float catches = w.x < DRY ? 1.0 : clamp(clinging * 0.0035 * (0.4 + f.x) / (w.x + 0.15), 0.0, 1.0);
    vec2 stays = floats * catches;
    fragColor = vec4(floats - stays + inks, s.zw + stays);
}
