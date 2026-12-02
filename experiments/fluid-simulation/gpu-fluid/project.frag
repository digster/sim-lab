// Projection: subtracting the pressure gradient leaves the divergence-free
// part of the velocity (the Helmholtz-Hodge decomposition).

void main() {
    ivec2 p = ivec2(fragCoord);
    vec2 grad = 0.5 * vec2(CELL(pressure, p + ivec2(1, 0)).x - CELL(pressure, p - ivec2(1, 0)).x,
        CELL(pressure, p + ivec2(0, 1)).x - CELL(pressure, p - ivec2(0, 1)).x);
    vec2 v = CELL(velocity, p).xy - grad;
    vec2 res = iResolution.xy;
    if (p.x == 0 || p.y == 0 || p.x == int(res.x) - 1 || p.y == int(res.y) - 1) {
        v = vec2(0.0);
    }
    fragColor = vec4(v, 0.0, 1.0);
}
