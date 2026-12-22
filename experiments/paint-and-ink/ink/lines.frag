// The four portions that go along the rows and columns: each place takes what
// its neighbour sends it, and gets its own back as far as the fibres stop it.

void main() {
    ivec2 p = ivec2(fragCoord);
    vec4 w = texelFetch(water, p, 0);
    vec4 about[4];
    float any_ = w.x;
    for (int i = 0; i < 4; i++) {
        ivec2 q = p - lineWay(i);
        about[i] = onSheet(q) ? texelFetch(water, q, 0) : vec4(0.0);
        any_ += about[i].x;
    }
    if (any_ == 0.0 || iStep == 0) {
        fragColor = vec4(0.0);
        return;
    }
    vec4 f = texelFetch(fibres, p, 0);
    vec4 own = linesFrom(p, w);
    vec4 next;
    for (int i = 0; i < 4; i++) {
        ivec2 q = p - lineWay(i);
        float back = own[(i + 2) % 4];
        if (!onSheet(q)) {
            next[i] = back;
            continue;
        }
        vec4 o = about[i];
        float open = passes(f, w, texelFetch(fibres, q, 0), o, 1.0);
        next[i] = mix(back, linesFrom(q, o)[i], open);
    }
    fragColor = next;
}
