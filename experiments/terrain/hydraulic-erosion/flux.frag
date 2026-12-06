// Hydraulic erosion, pass 1 of 4: the flow through the pipes.
//
// After this step's rain, every cell's water surface (ground + water) is
// compared with each neighbour's; a pipe's flow speeds up in proportion to
// the difference (gravity pushing water through a pipe of cross-section
// CELL² and length CELL):  f ← max(0, KEEP·f + DT · CELL · g · Δh).
// If the four pipes together would take out more water than the cell holds,
// they are all scaled down to take exactly what it holds, so depth never
// goes negative. Beyond the square's edges the ground is at height 0 and
// dry, so water flows off low edges.

const ivec2 DIRS[4] = ivec2[4](ivec2(-1, 0), ivec2(1, 0), ivec2(0, -1), ivec2(0, 1));

void main() {
    ivec2 c = ivec2(fragCoord);
    if (iStep == 0) {
        fragColor = vec4(0.0);
        return;
    }
    vec4 g = GROUND(c);
    float depth = g.y + rainAt(c);
    float level = g.x + depth;
    vec4 f = FLUX(c) * KEEP;
    for (int k = 0; k < 4; k++) {
        ivec2 n = c + DIRS[k];
        float other = 0.0;
        if (inside(n)) {
            vec4 gn = GROUND(n);
            other = gn.x + gn.y + rainAt(n);
        }
        f[k] = max(0.0, f[k] + DT * CELL * G * (level - other));
    }
    float leaving = (f.x + f.y + f.z + f.w) * DT;
    float k = leaving > 0.0 ? min(1.0, depth * CELL * CELL / leaving) : 1.0;
    fragColor = f * k;
}
