// What the passes of the wash share: where water can go, and how much goes.
//
// `wash` holds, for every place: how the water moves (x, y), how deep it
// stands on the sheet (z), and how damp the sheet itself is (w).

const float WET = 0.002;
// Points of rough paper to a texel.
const float PAPER = 0.84;

bool onSheet(ivec2 p) {
    return p.x >= 0 && p.y >= 0 && p.x < int(SHEET.x) && p.y < int(SHEET.y);
}
vec4 washAt(ivec2 p) {
    return onSheet(p) ? texelFetch(wash, p, 0) : vec4(0.0);
}
/** What share of each pigment lying on the sheet the water lifts in one step, and what share of what is afloat settles. */
void exchange(float high, float deep, out vec4 up, out vec4 down) {
    if (deep <= WET) {
        // When the water is gone, all of it stays.
        up = vec4(0.0);
        down = vec4(1.0);
        return;
    }
    vec4 heavy = texelFetch(brush, ivec2(0, 3), 0);
    vec4 stains = texelFetch(brush, ivec2(1, 3), 0);
    vec4 likes = texelFetch(brush, ivec2(2, 3), 0) * grain;
    up = clamp(0.006 * heavy * (1.0 + (high - 1.0) * likes) / stains, 0.0, 0.5);
    // The shallower the water, the less keeps it afloat.
    down = clamp(0.010 * heavy * (1.0 - high * likes) * (1.0 + 0.05 / (deep + 0.02)), 0.0, 1.0);
}
/**
 * Water crossing from a to its neighbour b in one step, along axis 0 or 1.
 * Onto dry paper it does not go, however deep it stands: a wash keeps its
 * outline. Where the sheet is damp already it creeps on.
 */
float crossing(vec4 a, vec4 b, int axis) {
    float u = 0.5 * (a[axis] + b[axis]);
    vec4 from = u > 0.0 ? a : b;
    vec4 to = u > 0.0 ? b : a;
    if (from.z <= WET) return 0.0;
    if (to.z <= WET && to.w < 0.35) return 0.0;
    return clamp(u, -0.24, 0.24) * from.z;
}

float toSegment(vec2 p, vec2 a, vec2 b) {
    vec2 d = b - a;
    float t = clamp(dot(p - a, d) / max(dot(d, d), 1e-9), 0.0, 1.0);
    return distance(p, a + d * t);
}
/** What the brushes leave at a place in this step: paint, and water. A dry brush only touches the tops of the paper. */
void brushes(ivec2 texel, float high, out vec4 paint, out float water) {
    vec2 p = (vec2(texel) + 0.5) / SHEET.y;
    paint = vec4(0.0);
    water = 0.0;
    for (int k = 0; k < 3; k++) {
        vec4 kind = texelFetch(brush, ivec2(k, 2), 0);
        if (kind.w < 0.5) continue;
        vec4 move = texelFetch(brush, ivec2(k, 0), 0);
        float d = toSegment(p, move.xy, move.zw);
        if (d >= kind.x) continue;
        float dry = 0.75 - kind.y * 1.6;
        float share = smoothstep(kind.x, kind.x * 0.89, d) * smoothstep(dry, dry + 0.1, high) * kind.z;
        paint += texelFetch(brush, ivec2(k, 1), 0) * share;
        water += kind.y * share;
    }
}
