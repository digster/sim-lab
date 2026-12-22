// The canvas: how much of each of four paints lies at every place. Together
// they are how thick it lies, so there is no need to keep a height.

/** Paint going from a place to its neighbour: thick oil gives way only when the step between them is steep enough. */
vec4 slump(vec4 a, vec4 b) {
    float ha = dot(a, vec4(1.0));
    float hb = dot(b, vec4(1.0));
    float d = ha - hb;
    float over_ = max(abs(d) - stiffness, 0.0) * 0.12 * sign(d);
    return over_ > 0.0 ? a * over_ / max(ha, 1e-4) : b * over_ / max(hb, 1e-4);
}
void main() {
    if (iStep == 0) {
        fragColor = vec4(0.0);
        return;
    }
    ivec2 p = ivec2(fragCoord);
    ivec2 far = ivec2(SHEET) - 1;
    vec4 c = texelFetch(paint, p, 0);
    vec4 r = texelFetch(paint, min(p + ivec2(1, 0), far), 0);
    vec4 l = texelFetch(paint, max(p - ivec2(1, 0), ivec2(0)), 0);
    vec4 t = texelFetch(paint, min(p + ivec2(0, 1), far), 0);
    vec4 b = texelFetch(paint, max(p - ivec2(0, 1), ivec2(0)), 0);
    vec4 next = c - slump(c, r) - slump(c, l) - slump(c, t) - slump(c, b);
    vec2 at = fragCoord / SHEET.y;
    for (int k = 0; k < 9; k++) {
        vec4 kind = texelFetch(brush, ivec2(k, 1), 0);
        if (kind.x <= 0.0) continue;
        vec4 move = texelFetch(brush, ivec2(k, 0), 0);
        vec2 u = underBrush(at, move, kind.x);
        // Corners rounded off.
        float inside = 1.0 - pow(abs(u.x), 6.0) - u.y * u.y * (0.6 + 0.4 * abs(u.x));
        if (inside <= 0.0) continue;
        float hair = (0.5 + 0.5 * u.x) * float(HAIRS);
        float s = share(move, kind.x) * smoothstep(0.0, 0.25, inside);
        if (kind.y < 0.0) {
            // The knife: scrapes down to a thin even film.
            next *= 1.0 - s * smoothstep(0.02, 0.10, dot(next, vec4(1.0)));
            continue;
        }
        float down = reach(k, hair);
        vec4 holds = texelFetch(bristles, ivec2(clamp(int(hair), 0, HAIRS - 1), k), 0);
        // Along both edges it piles up a little: what the hairs push aside.
        float edge = 1.0 + 0.5 * smoothstep(0.72, 0.92, abs(u.x));
        // On bare canvas a hair that is nearly empty only touches the tops of the weave.
        float weave = 0.5 + 0.25 * sin(fragCoord.x * 1.9) + 0.25 * sin(fragCoord.y * 1.9);
        float full = dot(holds, vec4(1.0));
        float bite = mix(smoothstep(0.55, 0.75, weave + 1.6 * full), 1.0, smoothstep(0.0, 0.2, dot(next, vec4(1.0))));
        next += s * down * (LAYS * holds * edge * bite - TAKES * kind.y * next);
    }
    fragColor = max(next, 0.0);
}
