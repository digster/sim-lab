// Where a brush touches the canvas, and what passes between them.

const int HAIRS = 48;

/** A place as the brush sees it: x across it (-1 to 1), y along its way (-1 at its heel, 1 at its front). */
vec2 underBrush(vec2 p, vec4 move, float wide) {
    vec2 d = move.zw - move.xy;
    float l = length(d);
    vec2 way = l > 1e-5 ? d / l : vec2(0.0, 1.0);
    vec2 q = p - move.zw;
    // A flat brush: three times as wide as thick, and it reaches back over the way it came in this step.
    float along = dot(q, way);
    float thick = 0.34 * wide;
    along = along > 0.0 ? along / thick : -max(-along - l, 0.0) / thick;
    return vec2(dot(q, vec2(-way.y, way.x)) / wide, along);
}
/** How far hair number `h` of brush `k` reaches down: they are not all the same, which is what leaves furrows. */
float reach(int k, float h) {
    float a = smoothNoise(vec2(h * 0.9, float(k) * 11.0));
    float b = smoothNoise(vec2(h * 0.31 + 40.0, float(k) * 7.0));
    return clamp(0.15 + 0.75 * a + 0.35 * b, 0.0, 1.0);
}
/** Share of the paint that changes hands in this step: a place meets the brush for as long as it takes to pass. */
float share(vec4 move, float wide) {
    return clamp(distance(move.xy, move.zw) / (0.68 * wide) + 0.01, 0.0, 1.0);
}
const float LAYS = 0.55;   // of what a hair holds, against
const float TAKES = 0.42;  // of what lies there
const float HOLDS = 7.0;   // how much deeper the hairs' store is than the layer they leave
