// Velocity: the first pass of a step. Semi-Lagrangian advection of the last
// divergence-free velocity by itself, then forces: vorticity confinement,
// the pointer's drag and the jets. Walls stop the flow at the edges.

void main() {
    ivec2 p = ivec2(fragCoord);
    vec2 res = iResolution.xy;
    // Trace back along the flow and take the velocity found there
    // (bilinearly filtered): stable for any speed.
    vec2 here = texelFetch(projected, p, 0).xy;
    vec2 v = texture(projected, (fragCoord - here) / res).xy * dissipation;

    // Vorticity confinement (Fedkiw, Stam & Jensen 2001): push along the
    // edge of each swirl, towards its centre's spin, to put back the small
    // vortices numerical damping smears away.
    float w = curlAt(p);
    vec2 grad = vec2(abs(curlAt(p + ivec2(1, 0))) - abs(curlAt(p - ivec2(1, 0))),
        abs(curlAt(p + ivec2(0, 1))) - abs(curlAt(p - ivec2(0, 1)))) * 0.5;
    vec2 n = grad / (length(grad) + 1e-5);
    v += vorticity * vec2(n.y, -n.x) * w;

    // The pointer's drag: last frame's position (normalised) is in the 1×1
    // buffer `pointer`, which runs after this pass.
    vec4 before = texelFetch(pointer, ivec2(0), 0);
    if (iMouse.z > 0.5 && before.z > 0.5) {
        vec2 drag = iMouse.xy - before.xy * res;
        vec2 d = fragCoord - iMouse.xy;
        v += drag * 0.6 * exp(-dot(d, d) / (0.0012 * res.y * res.y));
    }
    if (jets != 0) {
        for (int i = 0; i < 2; i++) {
            vec2 at;
            vec2 dir;
            vec3 colour;
            jet(i, iTime, at, dir, colour);
            vec2 d = fragCoord - at * res;
            v += dir * 0.35 * exp(-dot(d, d) / (0.0004 * res.y * res.y));
        }
    }
    // No flow through the walls.
    if (p.x == 0 || p.y == 0 || p.x == int(res.x) - 1 || p.y == int(res.y) - 1) {
        v = vec2(0.0);
    }
    fragColor = vec4(v, 0.0, 1.0);
}
