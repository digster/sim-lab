// Lattice Boltzmann helpers (a GLSL library, put in front of each .frag).
//
// D2Q9: at each node of the 400×160 grid, nine populations f_i of fluid
// moving along c_i (rest, four axes, four diagonals), with weights w_i.
// The populations live in three buffers: f0 holds f0..f3, f1 holds f4..f7,
// f2 holds f8 and the node's density and velocity (for drawing). Buffer
// passes see the latest contents of buffers listed before them, so three
// copy passes (c0, c1, c2) first take the previous step's values; the
// update passes read only the copies.

#define AT(buffer, p) texelFetch(buffer, p, 0)

const ivec2 C[9] = ivec2[9](ivec2(0, 0), ivec2(1, 0), ivec2(0, 1), ivec2(-1, 0), ivec2(0, -1),
    ivec2(1, 1), ivec2(-1, 1), ivec2(-1, -1), ivec2(1, -1));
const float W[9] = float[9](4.0 / 9.0, 1.0 / 9.0, 1.0 / 9.0, 1.0 / 9.0, 1.0 / 9.0,
    1.0 / 36.0, 1.0 / 36.0, 1.0 / 36.0, 1.0 / 36.0);
const int OPPOSITE[9] = int[9](0, 3, 4, 1, 2, 7, 8, 5, 6);
const float U_IN = 0.1; // inflow speed, lattice units (well below the speed of sound, 1/√3)

bool wallCell(ivec2 c) {
    vec2 p = cellCentre(c);
    return solid(p) || texelFetch(walls, clamp(wallTexel(p, textureSize(walls, 0)), ivec2(0), textureSize(walls, 0) - 1), 0).x > 0.5;
}

// Population i at node p from the previous step (the copies).
float population(ivec2 p, int i) {
    if (i < 4) {
        return AT(c0, p)[i];
    }
    if (i < 8) {
        return AT(c1, p)[i - 4];
    }
    return AT(c2, p).x;
}

float equilibrium(int i, float rho, vec2 u) {
    float cu = 3.0 * dot(vec2(C[i]), u);
    return W[i] * rho * (1.0 + cu + 0.5 * cu * cu - 1.5 * dot(u, u));
}

// The relaxation time from the Reynolds number, for a body 32 cells
// across (the cylinder's diameter) at the inflow speed: ν = U D / Re and
// τ = 3ν + ½.
float tau() {
    return 3.0 * U_IN * 32.0 / reynolds + 0.5;
}

// One node's step: pull each population from the neighbour it streams from
// (bouncing back off walls), set the inlet and outlet, then collide (BGK:
// relax towards equilibrium). Returns all nine, post-collision, and the
// node's density and velocity.
void stepNode(ivec2 p, out float f[9], out float rho, out vec2 u) {
    int nx = CELLS.x;
    int ny = CELLS.y;
    for (int i = 0; i < 9; i++) {
        ivec2 from = p - C[i];
        from.y = (from.y + ny) % ny; // the tunnel's top and bottom wrap round
        if (from.x < 0) {
            from.x = 0;
        } else if (from.x >= nx) {
            from.x = nx - 1;
        }
        f[i] = wallCell(from) ? population(p, OPPOSITE[i]) : population(from, i);
    }
    rho = 0.0;
    u = vec2(0.0);
    for (int i = 0; i < 9; i++) {
        rho += f[i];
        u += f[i] * vec2(C[i]);
    }
    u /= max(rho, 1e-6);
    if (p.x == 0) {
        // Inlet: the free stream.
        rho = 1.0;
        u = vec2(U_IN, 0.0);
        for (int i = 0; i < 9; i++) {
            f[i] = equilibrium(i, rho, u);
        }
        return;
    }
    float relax = 1.0 / tau();
    for (int i = 0; i < 9; i++) {
        f[i] += (equilibrium(i, rho, u) - f[i]) * relax;
    }
}

float curlAt(ivec2 p) {
    ivec2 r = clamp(p + ivec2(1, 0), ivec2(0), CELLS - 1);
    ivec2 l = clamp(p - ivec2(1, 0), ivec2(0), CELLS - 1);
    ivec2 t = clamp(p + ivec2(0, 1), ivec2(0), CELLS - 1);
    ivec2 b = clamp(p - ivec2(0, 1), ivec2(0), CELLS - 1);
    return 0.5 * ((AT(f2, r).w - AT(f2, l).w) - (AT(f2, t).z - AT(f2, b).z));
}
