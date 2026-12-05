// Lattice Boltzmann: the update of f2 (population 8, and the node's density
// and velocity for drawing and for the smoke).

void main() {
    ivec2 p = ivec2(fragCoord);
    float f[9];
    float rho;
    vec2 u;
    if (iStep == 0) {
        vec2 start = vec2(U_IN, 0.01 * sin(float(p.x) * 0.1) * sin(float(p.y) * 0.13));
        fragColor = vec4(equilibrium(8, 1.0, start), 1.0, start);
        return;
    }
    stepNode(p, f, rho, u);
    if (wallCell(p)) {
        u = vec2(0.0);
    }
    fragColor = vec4(f[8], rho, u);
}
