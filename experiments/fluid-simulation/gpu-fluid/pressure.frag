// Pressure: one Jacobi iteration of the Poisson equation ∇²p = ∇·v. The
// manifest repeats this pass 30 times per step (repeat = 30), each run
// reading the last; the buffer keeps its contents between steps, so every
// step starts from the previous solution (a warm start).

void main() {
    ivec2 p = ivec2(fragCoord);
    float sum = CELL(pressure, p + ivec2(1, 0)).x + CELL(pressure, p - ivec2(1, 0)).x
        + CELL(pressure, p + ivec2(0, 1)).x + CELL(pressure, p - ivec2(0, 1)).x;
    fragColor = vec4((sum - CELL(divergence, p).x) * 0.25, 0.0, 0.0, 1.0);
}
