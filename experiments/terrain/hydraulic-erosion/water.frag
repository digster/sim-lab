// Hydraulic erosion, pass 2 of 4: move the water, and trade soil with the
// ground.
//
// Depth: what the cell's pipes send out leaves, what its neighbours' pipes
// send in arrives. Velocity: the water passing through the cell in each
// direction (the average of what flows in on one side and out on the
// other), over the cell's cross-section of water.
//
// Soil: running water can carry an amount of sediment (its capacity, as a
// depth of soil)
//   C = 0.015 · Kc · sin(slope) · |velocity| · min(depth / 0.01, 1),
// more on steep ground and in fast water, less in a thin film. Below
// capacity it dissolves ground into the water (rate `erosion`); above it,
// it drops sediment back (rate `deposition`). The next pass works out the
// ground's new height from the change in sediment, so soil is conserved.

const float MIN_SLOPE = 0.05;

void main() {
    ivec2 c = ivec2(fragCoord);
    if (iStep == 0) {
        fragColor = vec4(0.0);
        return;
    }
    vec4 g = GROUND(c);
    vec4 f = FLUX(c);
    float before = g.y + rainAt(c);
    // Inflow from each side: the left neighbour's right pipe, and so on.
    float fromLeft = c.x > 0 ? FLUX(c - ivec2(1, 0)).y : 0.0;
    float fromRight = c.x < N - 1 ? FLUX(c + ivec2(1, 0)).x : 0.0;
    float fromBelow = c.y > 0 ? FLUX(c - ivec2(0, 1)).w : 0.0;
    float fromAbove = c.y < N - 1 ? FLUX(c + ivec2(0, 1)).z : 0.0;
    float net = fromLeft + fromRight + fromBelow + fromAbove - (f.x + f.y + f.z + f.w);
    float depth = max(before + DT * net / (CELL * CELL), 0.0);

    float mean = max(0.5 * (before + depth), 1e-4);
    vec2 velocity = 0.5 * vec2(fromLeft - f.x + f.y - fromRight, fromBelow - f.z + f.w - fromAbove) / (CELL * mean);
    // At most one cell per step, so the next pass's look-back stays local.
    float fastest = CELL / DT;
    velocity *= min(1.0, fastest / max(length(velocity), 1e-6));

    // The ground's slope (central differences of its height).
    float bl = GROUND(ivec2(max(c.x - 1, 0), c.y)).x;
    float br = GROUND(ivec2(min(c.x + 1, N - 1), c.y)).x;
    float bd = GROUND(ivec2(c.x, max(c.y - 1, 0))).x;
    float bu = GROUND(ivec2(c.x, min(c.y + 1, N - 1))).x;
    float gradient = length(vec2(br - bl, bu - bd)) / (2.0 * CELL);
    float sine = gradient / sqrt(1.0 + gradient * gradient);

    float capacity = 0.015 * carrying * max(sine, MIN_SLOPE) * length(velocity) * min(depth / 0.01, 1.0);
    float s = g.z;
    float exchange = capacity > s ? erosion * 0.1 * (capacity - s) : -deposition * 0.1 * (s - capacity);
    fragColor = vec4(depth, max(s + exchange, 0.0), velocity);
}
