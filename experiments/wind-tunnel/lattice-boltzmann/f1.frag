// Lattice Boltzmann: the update of f1 (populations 4..7).

void main() {
    ivec2 p = ivec2(fragCoord);
    float f[9];
    float rho;
    vec2 u;
    if (iStep == 0) {
        vec2 start = vec2(U_IN, 0.01 * sin(float(p.x) * 0.1) * sin(float(p.y) * 0.13));
        fragColor = vec4(equilibrium(4, 1.0, start), equilibrium(5, 1.0, start), equilibrium(6, 1.0, start), equilibrium(7, 1.0, start));
        return;
    }
    stepNode(p, f, rho, u);
    fragColor = vec4(f[4], f[5], f[6], f[7]);
}
