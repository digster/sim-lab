// The sheet: paper lit from the upper left, the dried paint in it and the
// paint in the water over it as two layers (Kubelka and Munk), and a gleam
// where it is still wet.

vec4 fetch4(int which, ivec2 p) {
    ivec2 n = textureSize(wash, 0);
    p = clamp(p, ivec2(0), n - 1);
    return which == 0 ? texelFetch(settled, p, 0) : which == 1 ? texelFetch(afloat, p, 0) : texelFetch(wash, p, 0);
}
vec4 smooth4(int which, vec2 q) {
    vec2 t = q - 0.5;
    ivec2 i = ivec2(floor(t));
    vec2 f = t - vec2(i);
    return mix(mix(fetch4(which, i), fetch4(which, i + ivec2(1, 0)), f.x), mix(fetch4(which, i + ivec2(0, 1)), fetch4(which, i + ivec2(1, 1)), f.x), f.y);
}
void main() {
    vec2 q = toSheet(fragCoord, iResolution.xy);
    float out_ = beyond(q);
    if (out_ > 1.0) {
        fragColor = vec4(table(q), 1.0);
        return;
    }
    vec2 at = q * PAPER;
    float h = paperHeight(at);
    vec2 e = vec2(0.8, 0.0);
    vec2 g = vec2(paperHeight(at + e) - paperHeight(at - e), paperHeight(at + e.yx) - paperHeight(at - e.yx));
    vec4 w = smooth4(2, q);
    vec4 lies = smooth4(0, q);
    vec4 swims = smooth4(1, q);
    if (show == 1) {
        // The water alone: how deep, and how damp the sheet.
        fragColor = vec4(mix(vec3(0.93, 0.91, 0.86), vec3(0.62, 0.72, 0.80), w.w) - vec3(0.55, 0.35, 0.1) * min(w.z * 2.0, 1.0), 1.0);
        return;
    }
    vec3 paper = vec3(0.955, 0.945, 0.915);
    vec3 c = mixed(palette, lies * 1.5, paper);
    c = mixed(palette, swims * 1.5, c);
    // Light along the sheet shows its tooth; wet paper is smooth, darker, and shines.
    float wet = smoothstep(0.0, 0.05, w.z);
    vec3 m = normalize(vec3(-g * mix(2.4, 0.5, wet), 1.0));
    c *= 0.80 + 0.235 * dot(m, normalize(vec3(-0.6, 0.7, 0.9)));
    c *= 1.0 - 0.05 * w.w;
    vec2 s = 0.5 * vec2(smooth4(2, q + vec2(1.0, 0.0)).z - smooth4(2, q - vec2(1.0, 0.0)).z, smooth4(2, q + vec2(0.0, 1.0)).z - smooth4(2, q - vec2(0.0, 1.0)).z);
    vec3 k = normalize(vec3(-s * 9.0 - g * 0.25, 1.0));
    c += wet * 0.3 * pow(max(dot(k, normalize(vec3(-0.25, 0.32, 1.0))), 0.0), 60.0) * smoothstep(0.0, 0.3, length(s) * 20.0);
    fragColor = vec4(pow(clamp(c, 0.0, 1.0), vec3(1.0 / 1.12)), 1.0);
}
