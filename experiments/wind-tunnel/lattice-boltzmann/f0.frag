// Lattice Boltzmann: the update of f0 (populations 0..3). Each update pass
// computes the whole node's step and keeps its own share; the others are
// in f1.frag and f2.frag.

void main() {
    ivec2 p = ivec2(fragCoord);
    float f[9];
    float rho;
    vec2 u;
    if (iStep == 0) {
        // The free stream everywhere, with a small wobble to break symmetry.
        vec2 start = vec2(U_IN, 0.01 * sin(float(p.x) * 0.1) * sin(float(p.y) * 0.13));
        fragColor = vec4(equilibrium(0, 1.0, start), equilibrium(1, 1.0, start), equilibrium(2, 1.0, start), equilibrium(3, 1.0, start));
        return;
    }
    stepNode(p, f, rho, u);
    fragColor = vec4(f[0], f[1], f[2], f[3]);
}
