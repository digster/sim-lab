// Grid Navier-Stokes, pass 3: one Jacobi iteration of ∇²p = ∇·v (repeated
// 40 times per step, warm-started from the last step). Next to a wall the
// wall's pressure is taken equal to the cell's own (no flow through the
// wall: ∂p/∂n = 0); at the outlet the pressure is held at 0.

float neighbour(ivec2 p, ivec2 d, float own) {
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
    if (wallCell(p)) {
        fragColor = vec4(0.0);
        return;
    }
    float own = CELL(pressure, p).x;
    float sum = neighbour(p, ivec2(1, 0), own) + neighbour(p, ivec2(-1, 0), own)
        + neighbour(p, ivec2(0, 1), own) + neighbour(p, ivec2(0, -1), own);
    fragColor = vec4((sum - CELL(divergence, p).x) * 0.25, 0.0, 0.0, 1.0);
}
