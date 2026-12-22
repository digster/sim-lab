// The sheet: thin paper with its fibres, the inks in it, and a little darker
// where it is wet.

vec4 fetch4(int which, ivec2 p) {
    p = clamp(p, ivec2(0), ivec2(SHEET) - 1);
    return which == 0 ? texelFetch(stain, p, 0) : which == 1 ? texelFetch(water, p, 0) : texelFetch(fibres, p, 0);
}
vec4 smooth4(int which, vec2 q) {
    vec2 t = q - 0.5;
    ivec2 i = ivec2(floor(t));
    vec2 f = t - vec2(i);
    return mix(mix(fetch4(which, i), fetch4(which, i + ivec2(1, 0)), f.x), mix(fetch4(which, i + ivec2(0, 1)), fetch4(which, i + ivec2(1, 1)), f.x), f.y);
}
void main() {
    vec2 q = toSheet(fragCoord, iResolution.xy);
    if (beyond(q) > 1.0) {
        fragColor = vec4(table(q), 1.0);
        return;
    }
    vec4 f = smooth4(2, q);
    vec4 w = smooth4(1, q);
    vec3 c = vec3(0.945, 0.925, 0.88) * (0.975 + 0.035 * f.w) + 0.02 * (f.x - 0.4);
    if (show == 1) {
        // Water, with its way as the hue.
        vec3 blue = mix(c, vec3(0.16, 0.38, 0.66), clamp(w.x, 0.0, 1.0) * 0.85);
        fragColor = vec4(blue + 3.0 * vec3(length(w.yz)), 1.0);
        return;
    }
    if (show == 2) {
        fragColor = vec4(mix(vec3(0.10, 0.11, 0.14), vec3(0.95, 0.90, 0.78), f.x), 1.0);
        return;
    }
    vec4 s = smooth4(0, q);
    vec2 inks = s.xy + s.zw;
    // Beer's law: soot is nearly black, thinned a little brown; vermilion lets the red through.
    c *= exp(-inks.x * vec3(2.9, 2.95, 3.0));
    c *= exp(-inks.y * vec3(0.16, 2.0, 2.5));
    c *= 1.0 - 0.10 * smoothstep(0.0, 0.7, w.x);
    fragColor = vec4(c, 1.0);
}
