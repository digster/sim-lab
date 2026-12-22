// What the brushes leave at a place in this step: two inks, and water.

void laid(ivec2 texel, vec4 paper, out vec2 inks, out float wet) {
    vec2 p = (vec2(texel) + 0.5) / SHEET.y;
    inks = vec2(0.0);
    wet = 0.0;
    for (int k = 0; k < 3; k++) {
        vec4 kind = texelFetch(brush, ivec2(k, 1), 0);
        if (kind.z <= 0.0) continue;
        vec4 move = texelFetch(brush, ivec2(k, 0), 0);
        vec2 d = move.zw - move.xy;
        float l = max(length(d), 1e-6);
        float t = clamp(dot(p - move.xy, d) / (l * l), 0.0, 1.0);
        vec2 off = p - move.xy - d * t;
        float r = length(off) / kind.x;
        if (r >= 1.0) continue;
        // Across the brush: darker towards the side that was dipped.
        float across = (d.x * off.y - d.y * off.x) / (l * kind.x);
        // Nearly dry, its hairs part: lines of paper show along the stroke, and only the fibres on top take ink.
        float hairs = smoothNoise(vec2(across * 9.0 + float(k) * 7.0, 3.0)) * 0.7 + 0.3 * paper.x;
        float dry = smoothstep(0.30, 0.06, kind.y);
        float share = kind.z * smoothstep(1.0, 0.86, r) * mix(1.0, smoothstep(0.42, 0.62, hairs), dry);
        inks += texelFetch(brush, ivec2(k, 2), 0).xy * share * (1.0 - kind.w * (0.5 + 0.5 * across));
        wet += kind.y * share;
    }
}
