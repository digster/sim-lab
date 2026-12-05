// Flowing lava, pass 1 of 2: how much lava leaves each cell towards each of
// its four neighbours (right, up, left, down in xyzw), by the "virtual
// pipes" model of shallow flow (O'Brien and Hodgins 1995; Mei, Decaudin and
// Hu 2007, for terrain erosion on the GPU).
//
// A pipe joins each pair of neighbouring cells. The flow in it is pushed by
// the difference in surface height (ground plus lava) and kept from one
// step to the next, damped: lava is viscous, so most of the push is lost
// each step. And lava stiffens as it cools: the push is scaled by a
// fluidity that falls from 1 at 1100 °C to 0 at 700 °C, where it has
// crusted over and stops. A cell never sends more than it holds.

#define LAVA(c) texelFetch(lava, c, 0)
#define FLUX(c) texelFetch(flux, c, 0)

const float DT = 0.05;
const float PUSH = 30.0;
const float DAMPING = 0.8;

float surfaceAt(ivec2 c) {
    vec2 uv = (vec2(c) + 0.5) / float(CELLS);
    return ground(uv) + LAVA(c).x;
}

void main() {
    ivec2 c = ivec2(fragCoord);
    if (iStep == 0) {
        fragColor = vec4(0.0);
        return;
    }
    vec4 s = LAVA(c);
    float fluidity = smoothstep(700.0, 1100.0, s.y);
    float here = surfaceAt(c);
    ivec2 dirs[4] = ivec2[4](ivec2(1, 0), ivec2(0, 1), ivec2(-1, 0), ivec2(0, -1));
    vec4 old = FLUX(c);
    vec4 f;
    for (int k = 0; k < 4; k++) {
        ivec2 n = c + dirs[k];
        bool inside = n.x >= 0 && n.y >= 0 && n.x < CELLS && n.y < CELLS;
        // Lava may leave over the bottom edge; the other edges are walls.
        float drop = inside ? here - surfaceAt(n) : (k == 3 ? 0.05 : -1.0);
        f[k] = max(0.0, old[k] * DAMPING + DT * PUSH * drop * fluidity);
    }
    float total = (f.x + f.y + f.z + f.w) * DT;
    if (total > s.x) {
        f *= s.x / max(total, 1e-9);
    }
    fragColor = f;
}
