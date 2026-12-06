// What the hydraulic erosion passes share: the grid, the time step, rain,
// and reading the buffers. The method is Mei, Decaudin and Hu's "Fast
// Hydraulic Erosion Simulation and Visualization on GPU" (2007): shallow
// water moved through "virtual pipes" between neighbouring cells, carrying
// soil it dissolves where it runs fast and drops where it slows.
//
// Buffers (256×256 each, one cell per texel):
//   flux    (L, R, B, T) water each cell sends to its left, right, lower and
//           upper neighbour (volume per time);
//   water   (d, s, u, v) water depth, sediment carried and velocity, after
//           this step's flow and soil exchange;
//   moved   (b, d, s, −) the terrain's height, water depth and sediment
//           after the sediment has moved and some water evaporated;
//   ground  the same at the end of the step, after banks too steep to
//           stand have collapsed.
// Units are world units (the square is 20 across); time is in DT steps.

#define GROUND(c) texelFetch(ground, c, 0)
#define FLUX(c) texelFetch(flux, c, 0)
#define WATER(c) texelFetch(water, c, 0)
#define MOVED(c) texelFetch(moved, c, 0)

const int N = 256;
const float CELL = SIZE / 256.0;
const float DT = 0.03;
const float G = 9.81;
// Flux kept from one step to the next: a little friction, so the water
// does not slosh about for ever.
const float KEEP = 0.995;

bool inside(ivec2 c) {
    return c.x >= 0 && c.y >= 0 && c.x < N && c.y < N;
}

// What the pointer's ray can hit (for ../shared/aim.frag): land or water.
float surfaceAt(vec2 uv) {
    vec4 g = textureLod(ground, uv, 0.0);
    return g.x + g.y;
}

// Rain falling on a cell this step (a depth): steady, a little uneven from
// cell to cell and step to step, and a cloudburst under the pointer.
float rainAt(ivec2 c) {
    float r = rain * 0.0025 * DT * (0.3 + 1.4 * hash12(vec2(c) + vec2(17.0, 31.0) * float(iStep % 4096)));
    vec4 aimed = texelFetch(aim, ivec2(0), 0);
    if (aimed.z > 0.5 && distance(vec2(c) + 0.5, aimed.xy * float(N)) < 5.0) {
        r += 0.15 * DT;
    }
    return r;
}
