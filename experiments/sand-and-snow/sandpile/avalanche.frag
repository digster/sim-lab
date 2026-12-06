// The sandpile, one step: sand lands, and sand that is moving slides.
//
// Sand has two critical angles. Still sand stands until its slope passes
// the **maximum angle of stability** (`start`, about 35° for dry sand);
// then it gives way, and the moving sand keeps going until the slope has
// fallen to the **angle of repose** (`stop`, about 32°). A heap fed from the
// top therefore does not slide steadily: its flanks steepen slowly to the
// higher angle, then let go in an avalanche that runs down and leaves them
// at the lower one, again and again (Bagnold; Jaeger, Liu and Nagel, 1989).
//
// Each cell remembers whether it is moving (y). It moves next step if its
// steepest slope is above `start`, or above `stop` while it or a neighbour
// is already moving: avalanches spread to sand that is steep enough to go
// once disturbed. Moving sand stops within half a degree of the angle of
// repose (it only approaches it, halving the excess each step).
//
// A moving cell sends sand to its lower neighbours much as in Thermal
// Erosion (Terrain and Erosion): its largest excess, times `rate`, halved,
// shared in proportion to each neighbour's excess. But "too steep" is
// judged along the slope, not along the grid: a cone at the angle of repose
// drops to a neighbour by tan(stop) × distance × cos(angle between the
// neighbour's direction and downhill), so that is each neighbour's
// threshold, with downhill from a Sobel gradient (which treats all
// directions nearly alike). With the usual threshold of tan(stop) ×
// distance for every neighbour, slopes facing between the grid's eight
// directions could stand about 8% steeper, and heaps grow as octagonal
// pyramids. Where the gradient is nearly flat (the tip of a spike) the
// usual threshold is used.
//
// Every cell gathers what its moving neighbours send it, so sand is
// conserved. Moving or not is read from the previous step, so sender and
// receiver agree.

const ivec2 DIRS[8] = ivec2[8](ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1), ivec2(1, 1), ivec2(-1, -1),
    ivec2(-1, 1), ivec2(1, -1));

bool inside(ivec2 c) {
    return c.x >= 0 && c.y >= 0 && c.x < N && c.y < N;
}

// The surface's gradient at cell `a` (Sobel: rise per unit, uphill).
vec2 gradientAt(ivec2 a) {
    float l = PILE(a + ivec2(-1, 0)).x;
    float r = PILE(a + ivec2(1, 0)).x;
    float d = PILE(a + ivec2(0, -1)).x;
    float u = PILE(a + ivec2(0, 1)).x;
    float ld = PILE(a + ivec2(-1, -1)).x;
    float rd = PILE(a + ivec2(1, -1)).x;
    float lu = PILE(a + ivec2(-1, 1)).x;
    float ru = PILE(a + ivec2(1, 1)).x;
    return vec2((ru + 2.0 * r + rd) - (lu + 2.0 * l + ld), (lu + 2.0 * u + ru) - (ld + 2.0 * d + rd)) / (8.0 * CELL);
}

// The slope that decides whether sand moves: the gradient's, or for a
// spike (whose gradient is nearly flat) its steepest drop to a neighbour.
float slopeAt(ivec2 a) {
    float h = PILE(a).x;
    float drop = 0.0;
    for (int k = 0; k < 8; k++) {
        ivec2 n = a + DIRS[k];
        if (inside(n)) {
            drop = max(drop, (h - PILE(n).x) / (CELL * (k < 4 ? 1.0 : 1.41421356)));
        }
    }
    return max(length(gradientAt(a)), 0.7 * drop);
}

// How much sand moving cell `a` sends to `a + DIRS[to]` this step.
float share(ivec2 a, int to) {
    vec4 s = PILE(a);
    if (s.y < 0.5) {
        return 0.0;
    }
    float tanStop = tan(radians(stop));
    vec2 g = gradientAt(a);
    float steep = length(g);
    bool along = steep > 0.2 * tanStop;
    vec2 down = along ? -g / steep : vec2(0.0);
    float largest = 0.0;
    float total = 0.0;
    float mine = 0.0;
    for (int k = 0; k < 8; k++) {
        ivec2 n = a + DIRS[k];
        float len = k < 4 ? 1.0 : 1.41421356;
        float facing = along ? max(dot(vec2(DIRS[k]) / len, down), 0.0) : 1.0;
        // Nothing leaves the square.
        float drop = inside(n) ? s.x - PILE(n).x : 0.0;
        float e = max(drop - tanStop * CELL * len * facing, 0.0);
        largest = max(largest, e);
        total += e;
        mine = k == to ? e : mine;
    }
    return total > 0.0 ? rate * 0.5 * largest * mine / total : 0.0;
}

void main() {
    ivec2 c = ivec2(fragCoord);
    if (iStep == 0) {
        fragColor = vec4(0.0);
        return;
    }
    vec4 s = PILE(c);
    float h = s.x;
    for (int k = 0; k < 8; k++) {
        h -= share(c, k);
        ivec2 n = c + DIRS[k];
        // k ^ 1 is the opposite direction.
        if (inside(n)) {
            h += share(n, k ^ 1);
        }
    }

    // Sand landing: a small stream under the spout or the pointer, a
    // little uneven from step to step.
    vec4 aimed = texelFetch(aim, ivec2(0), 0);
    float d = distance(vec2(c) + 0.5, aimed.xy * float(N));
    float landed = d < 3.0 ? pour * 0.0006 * (0.6 + 0.8 * hash12(vec2(c) + float(iStep % 997))) : 0.0;
    h += landed;

    // Moving next step? Steeper than the angle that starts sand, or steeper
    // than the one that stops it while sand here or next door is moving.
    bool nearMoving = s.y > 0.5;
    for (int k = 0; k < 4; k++) {
        nearMoving = nearMoving || PILE(c + DIRS[k]).y > 0.5;
    }
    float slope = slopeAt(c);
    bool moving = slope > tan(radians(start)) || (nearMoving && slope > tan(radians(stop + 0.5)));
    // Recently landed sand, fading: colours the fresh sand from the stream.
    float fresh = min(s.z * 0.998 + landed * 200.0, 1.0);
    fragColor = vec4(h, moving ? 1.0 : 0.0, fresh, 0.0);
}
