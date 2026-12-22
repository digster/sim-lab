// How much water each place holds and how it moves, from the nine portions
// there, with what the brush brings and the air takes.

void main() {
    if (iStep == 0) {
        fragColor = vec4(0.0);
        return;
    }
    ivec2 p = ivec2(fragCoord);
    vec4 was = texelFetch(water, p, 0);
    vec4 l = texelFetch(lines, p, 0);
    vec4 d = texelFetch(diagonals, p, 0);
    vec2 inks;
    float more;
    laid(p, texelFetch(fibres, p, 0), inks, more);
    // The portion at rest, evened out like the others; all that comes or goes, comes to it or goes from it.
    float flows = smoothstep(0.0, 0.5, was.x);
    float rest = mix(was.w, 4.0 / 9.0 * (was.x - flows * 1.5 * dot(was.yz, was.yz)), 0.6);
    float all = max(rest, 0.0) + dot(l, vec4(1.0)) + dot(d, vec4(1.0));
    // The paper holds only so much.
    rest += min(1.9 * more, max(4.0 - all, 0.0));
    rest -= min(drying * 0.00022 * smoothstep(0.0, 0.01, all), max(rest, 0.0) * 0.5);
    all = rest + dot(l, vec4(1.0)) + dot(d, vec4(1.0));
    vec2 u = vec2(l.x - l.z + d.x - d.y - d.z + d.w, l.y - l.w + d.x + d.y - d.z - d.w);
    float fast = length(u);
    if (fast > 0.3) u *= 0.3 / fast;
    if (all < 1e-5) fragColor = vec4(0.0);
    else fragColor = vec4(all, u, rest);
}
