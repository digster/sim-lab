// Grid Navier-Stokes, pass 4: subtract the pressure gradient, leaving a
// velocity with no divergence, then put the boundaries back.

float pressureAt(ivec2 p, ivec2 d, float own) {
    ivec2 n = p + d;
    if (n.x < 0 || n.y < 0 || n.y >= int(iResolution.y) || wallCell(n)) {
        return own;
    }
    if (n.x >= int(iResolution.x)) {
        return 0.0;
    }
    return CELL(pressure, n).x;
}

void main() {
    ivec2 p = ivec2(fragCoord);
    float own = CELL(pressure, p).x;
    vec2 grad = 0.5 * vec2(pressureAt(p, ivec2(1, 0), own) - pressureAt(p, ivec2(-1, 0), own),
        pressureAt(p, ivec2(0, 1), own) - pressureAt(p, ivec2(0, -1), own));
    vec2 v = CELL(velocity, p).xy - grad;
    if (p.x == 0) {
        v = vec2(wind, 0.0);
    }
    if (p.y == 0 || p.y == int(iResolution.y) - 1) {
        v.y = 0.0;
    }
    if (wallCell(p)) {
        v = vec2(0.0);
    }
    fragColor = vec4(v, 0.0, 1.0);
}
