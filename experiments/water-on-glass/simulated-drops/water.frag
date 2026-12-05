// Simulated drops: the buffer pass. The pane is a grid of cells (the buffer
// `water`, about 12 pixels each); a cell holds at most one drop:
//
//   x  its mass (1 is roughly a drop 0.84 cells across)
//   yz where its centre is in the cell (−0.5..0.5, y up)
//   w  how wet the glass is here (1 where water just passed, fading)
//
// Each step:
// - A drop lighter than the `stickiness` threshold stays put: the glass pins
//   it. A heavier one slides down, faster the heavier it is, wandering a
//   little sideways. When its centre leaves the cell it moves to the
//   neighbour below (or beside), leaving a little of its water behind: the
//   trail of droplets real drops leave.
// - Every cell gathers: its own drop if it stays (or the residue if it
//   left), plus any neighbour's drop that moves in. Drops arriving in the
//   same cell merge: masses add, centres average by mass. Each cell works
//   out its neighbours' moves with the same hash, so they all agree.
// - Rain adds small drops at random, the pointer adds water where it is
//   pressed, and the smallest droplets slowly evaporate.

#define CELL(c) texelFetch(water, c, 0)

// A random number for cell `c` this step; `salt` picks an independent one.
float rnd(ivec2 c, float salt) {
    return hash(vec2(c) + vec2(float(iStep % 4096) * 0.731, salt * 17.13));
}

bool inside(ivec2 c) {
    return c.x >= 0 && c.y >= 0 && c.x < int(iResolution.x) && c.y < int(iResolution.y);
}

// What the drop in cell `c` does this step: its new centre (relative to the
// cell it ends up in) and the cell it moves to (dir; 0 if it stays).
struct Move {
    vec2 centre;
    ivec2 dir;
};

Move plan(ivec2 c) {
    vec4 s = CELL(c);
    Move m = Move(s.yz, ivec2(0));
    if (s.x <= stickiness) {
        return m;
    }
    float v = clamp((s.x - stickiness) * 0.12 + 0.04, 0.0, 0.5);
    vec2 o = s.yz + vec2((rnd(c, 1.0) - 0.5) * 0.6 * v, -v);
    m.dir = ivec2(o.x > 0.5 ? 1 : (o.x < -0.5 ? -1 : 0), o.y < -0.5 ? -1 : 0);
    m.centre = o - vec2(m.dir);
    return m;
}

// The water a moving drop leaves in the cell it leaves.
float residue(float mass) {
    return min(mass * 0.1, 0.12);
}

void main() {
    ivec2 c = ivec2(fragCoord);
    if (iStep == 0) {
        // A window that has been out in the rain: scattered droplets and a
        // few drops already heavy enough to go.
        float n = rnd(c, 3.0);
        float mass = n < 0.35 ? 0.05 + 0.7 * pow(rnd(c, 4.0), 2.0) : 0.0;
        if (rnd(c, 5.0) < 0.006) {
            mass = 1.5 + 2.0 * rnd(c, 6.0);
        }
        fragColor = vec4(mass, (vec2(rnd(c, 7.0), rnd(c, 8.0)) - 0.5) * 0.6, 0.0);
        return;
    }

    vec4 s = CELL(c);
    Move own = plan(c);
    float mass;
    vec2 weighted;
    bool flowed = false;
    if (own.dir == ivec2(0)) {
        mass = s.x;
        weighted = own.centre * s.x;
    } else {
        mass = residue(s.x);
        weighted = s.yz * mass;
        flowed = true;
    }
    // Drops arriving from above or beside.
    for (int dy = 0; dy <= 1; dy++) {
        for (int dx = -1; dx <= 1; dx++) {
            ivec2 from = c + ivec2(dx, dy);
            if ((dx == 0 && dy == 0) || !inside(from)) {
                continue;
            }
            Move m = plan(from);
            if (m.dir == ivec2(-dx, -dy)) {
                float arriving = CELL(from).x - residue(CELL(from).x);
                mass += arriving;
                weighted += arriving * m.centre;
                flowed = true;
            }
        }
    }

    // Rain: a new small drop now and then, merging with whatever is here.
    if (rnd(c, 9.0) < rain * 0.0015) {
        float drop = 0.06 + 0.3 * rnd(c, 10.0);
        vec2 at = (vec2(rnd(c, 11.0), rnd(c, 12.0)) - 0.5) * 0.8;
        mass += drop;
        weighted += drop * at;
    }
    // The pointer pours water where it is pressed.
    if (iMouse.z > 0.5 && iMouse.w > 0.5 && distance(vec2(c) + 0.5, iMouse.xy) < 1.5) {
        mass += 0.25;
    }
    // The finest droplets evaporate, so the glass does not fill up.
    if (mass < 0.2) {
        mass *= 0.9993;
    }

    vec2 centre = mass > 1e-6 ? clamp(weighted / mass, -0.5, 0.5) : vec2(0.0);
    float wet = max(s.w * 0.996, flowed ? 1.0 : 0.0);
    fragColor = vec4(mass, centre, wet);
}
