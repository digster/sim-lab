// Second pass: the pigment in the water. It goes where the water goes, and
// gives and takes what the first pass settled and lifted. That pass has
// already been, so what lay on the sheet before is worked back from what
// lies there now, and nothing is lost between the two.

void main() {
    if (iStep == 0) {
        fragColor = vec4(0.0);
        return;
    }
    ivec2 p = ivec2(fragCoord);
    vec4 w = washAt(p);
    vec4 near[4] = vec4[4](washAt(p + ivec2(1, 0)), washAt(p - ivec2(1, 0)), washAt(p + ivec2(0, 1)), washAt(p - ivec2(0, 1)));
    float rough = texelFetch(sheet, p, 0).x;
    vec4 paint;
    float water;
    brushes(p, rough, paint, water);
    if (w.z <= WET && max(max(near[0].z, near[1].z), max(near[2].z, near[3].z)) <= WET) {
        // Dry all round: what was afloat here has settled.
        fragColor = paint;
        return;
    }
    float high = rough * 1.25;
    vec4 g = texelFetch(afloat, p, 0);
    vec4 now = texelFetch(settled, p, 0);
    vec4 up, down;
    exchange(high, w.z, up, down);
    vec4 before = (now - down * g) / (1.0 - up);
    vec4 next = g - down * g + up * before;
    // In and out over the four sides, each with the strength of the water it comes from.
    for (int k = 0; k < 4; k++) {
        ivec2 d = k < 2 ? ivec2(1 - 2 * k, 0) : ivec2(0, 5 - 2 * k);
        vec4 o = near[k];
        bool ahead = k == 0 || k == 2;
        float f = ahead ? crossing(w, o, k / 2) : crossing(o, w, k / 2);
        float leaving = ahead ? f : -f;
        bool both = w.z > WET && o.z > WET;
        if (leaving > 0.0) next -= g * min(leaving / max(w.z, WET), 0.24);
        if ((leaving < 0.0 || both) && onSheet(p + d)) {
            vec4 there = texelFetch(afloat, p + d, 0);
            if (leaving < 0.0) next += there * min(-leaving / max(o.z, WET), 0.24);
            // A little spreads by itself, in water that stands.
            if (both) next += 0.012 * (there - g);
        }
    }
    fragColor = max(next + paint, 0.0);
}
