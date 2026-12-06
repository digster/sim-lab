// Thermal erosion, the buffer pass: loose material slides downhill wherever
// the ground is steeper than its angle of repose (Musgrave, Kolb and Mace,
// 1989). The buffer `land` (256×256) holds the height (x, world units).
//
// Each step, every cell compares itself with its eight neighbours. A drop
// d to a neighbour at distance L (one cell, or √2 diagonally) is too steep
// when it exceeds the talus height T·L, T = tan(repose) × cell size; call
// the excess e = d − T·L. The cell sends away rate × (largest e) / 2,
// shared among the too-steep neighbours in proportion to their e. Halving
// it means two cells never swap places in one step.
//
// A GPU cell can only write itself, so every cell gathers: it subtracts
// what it sends and adds what each neighbour sends it, working out each
// neighbour's sending from that neighbour's own neighbours (two rings of
// reads). What leaves one cell arrives at another, and nothing slides off
// the square's edges, so material is conserved.
//
// Pressing on the land drops rock there (a column too steep to stand),
// which slumps into a cone at the angle of repose.

#define LAND(c) texelFetch(land, clamp(c, ivec2(0), ivec2(iResolution.xy) - 1), 0).x

const float CELL = SIZE / 256.0;
const ivec2 DIRS[8] = ivec2[8](ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1), ivec2(1, 1), ivec2(-1, -1),
    ivec2(-1, 1), ivec2(1, -1));

bool inside(ivec2 c) {
    return c.x >= 0 && c.y >= 0 && c.x < int(iResolution.x) && c.y < int(iResolution.y);
}

// How much material moves from cell `a` to its neighbour `a + DIRS[to]`.
float share(ivec2 a, int to) {
    float talus = tan(radians(repose)) * CELL;
    float h = LAND(a);
    float largest = 0.0;
    float total = 0.0;
    float mine = 0.0;
    for (int k = 0; k < 8; k++) {
        ivec2 n = a + DIRS[k];
        // Nothing slides off the square's edges.
        float drop = inside(n) ? h - LAND(n) : 0.0;
        float e = max(drop - talus * (k < 4 ? 1.0 : 1.41421356), 0.0);
        largest = max(largest, e);
        total += e;
        mine = k == to ? e : mine;
    }
    return total > 0.0 ? rate * 0.5 * largest * mine / total : 0.0;
}

void main() {
    ivec2 c = ivec2(fragCoord);
    if (iStep == 0) {
        fragColor = vec4(startingHeight(fragCoord / iResolution.xy), 0.0, 0.0, 1.0);
        return;
    }
    float h = LAND(c);
    for (int k = 0; k < 8; k++) {
        h -= share(c, k);
        ivec2 n = c + DIRS[k];
        // The neighbour sends to us in the opposite direction (k ^ 1 pairs
        // each direction with its opposite in DIRS).
        if (inside(n)) {
            h += share(n, k ^ 1);
        }
    }
    // Rock dropped under the pointer (../shared/aim.frag found where).
    vec4 aimed = texelFetch(aim, ivec2(0), 0);
    if (aimed.z > 0.5 && length(vec2(c) + 0.5 - aimed.xy * iResolution.xy) < 2.5) {
        h += 0.02;
    }
    fragColor = vec4(h, 0.0, 0.0, 1.0);
}
