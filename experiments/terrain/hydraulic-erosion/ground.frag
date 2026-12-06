// Hydraulic erosion, pass 4 of 4: banks collapse.
//
// Water digs where it runs fastest, so on a grid it can cut a single cell
// far below its neighbours, or leave one standing far above them, and those
// needles feed on themselves. Real banks cannot stand that steep: loose
// ground slides until it is no steeper than about 30–45°. So after the
// water's work, the ground slips as in Thermal Erosion (Mei et al. pair the
// two the same way): a cell steeper than `bank` degrees towards any of its
// eight neighbours sends part of the excess to them, gathered here from both
// sides. It only acts where slopes are steeper than the angle, so valleys
// keep their shape while needles and overhanging banks fall in.

#define BED(c) MOVED(c).x

const ivec2 DIRS[8] = ivec2[8](ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1), ivec2(1, 1), ivec2(-1, -1),
    ivec2(-1, 1), ivec2(1, -1));

// How much ground slides from cell `a` to its neighbour `a + DIRS[to]`
// (the same rule as Thermal Erosion's, at half its rate).
float slide(ivec2 a, int to) {
    float talus = tan(radians(bank)) * CELL;
    float h = BED(a);
    float largest = 0.0;
    float total = 0.0;
    float mine = 0.0;
    for (int k = 0; k < 8; k++) {
        ivec2 n = a + DIRS[k];
        // Nothing slides off the square's edges.
        float drop = inside(n) ? h - BED(n) : 0.0;
        float e = max(drop - talus * (k < 4 ? 1.0 : 1.41421356), 0.0);
        largest = max(largest, e);
        total += e;
        mine = k == to ? e : mine;
    }
    return total > 0.0 ? 0.25 * largest * mine / total : 0.0;
}

void main() {
    ivec2 c = ivec2(fragCoord);
    if (iStep == 0) {
        fragColor = vec4(startingHeight(fragCoord / iResolution.xy), 0.0, 0.0, 0.0);
        return;
    }
    vec4 m = MOVED(c);
    float h = m.x;
    for (int k = 0; k < 8; k++) {
        h -= slide(c, k);
        ivec2 n = c + DIRS[k];
        // k ^ 1 is the opposite direction.
        if (inside(n)) {
            h += slide(n, k ^ 1);
        }
    }
    fragColor = vec4(h, m.y, m.z, 0.0);
}
