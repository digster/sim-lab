// The paint in the brushes: a row for every brush, a texel for every hair,
// four paints. A hair lays some of what it holds on the canvas and takes up some
// of what lies there, so a blue brush drawn through yellow goes green, and
// carries the green along.

void main() {
    int h = int(fragCoord.x);
    int k = int(fragCoord.y);
    vec4 kind = texelFetch(brush, ivec2(k, 1), 0);
    vec4 holds = texelFetch(bristles, ivec2(h, k), 0);
    if (kind.x <= 0.0 || iStep == 0) {
        fragColor = vec4(0.0);
        return;
    }
    if (kind.z > 0.5) {
        // Dipped, more in some hairs than in others.
        fragColor = texelFetch(brush, ivec2(k, 2), 0) * (0.75 + 0.5 * smoothNoise(vec2(float(h) * 0.23, float(iStep) * 0.37 + float(k))));
        return;
    }
    vec4 move = texelFetch(brush, ivec2(k, 0), 0);
    vec2 d = move.zw - move.xy;
    float l = length(d);
    vec2 way = l > 1e-5 ? d / l : vec2(0.0, 1.0);
    float across = (fragCoord.x / float(HAIRS)) * 2.0 - 1.0;
    // What lies under it, at three places along its thickness.
    vec4 there = vec4(0.0);
    for (int i = -1; i <= 1; i++) {
        vec2 p = (move.zw + vec2(-way.y, way.x) * across * kind.x + way * float(i) * 0.2 * kind.x) * SHEET.y;
        if (p.x > 0.0 && p.y > 0.0 && p.x < SHEET.x && p.y < SHEET.y) there += texelFetch(paint, ivec2(p), 0) / 3.0;
    }
    float s = share(move, kind.x) * reach(k, float(h));
    if (kind.y < 0.0) {
        // A knife takes all and gives nothing.
        fragColor = vec4(0.0);
        return;
    }
    fragColor = max(holds + s * (TAKES * kind.y * there - LAYS * holds) / HOLDS, 0.0);
}
