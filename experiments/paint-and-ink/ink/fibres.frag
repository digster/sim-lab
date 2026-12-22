// The paper: thousands of fibres, thrown down anyhow, worked out once and
// handed on from step to step. x: how much fibre lies here; y: the water a
// neighbour must hold before this place takes any in while dry; z: how freely
// water moves through it.

void main() {
    ivec2 p = ivec2(fragCoord);
    if (iStep > 0) {
        fragColor = texelFetch(fibres, p, 0);
        return;
    }
    // Every square of 24 texels has nine fibres beginning in it, up to 40 long.
    const int CELL = 24;
    ivec2 cell = p / CELL;
    float much = 0.0;
    for (int j = -2; j <= 2; j++) {
        for (int i = -2; i <= 2; i++) {
            ivec2 c = cell + ivec2(i, j);
            for (int k = 0; k < 9; k++) {
                float at = float(k) * 7.0;
                vec2 a = (vec2(c) + vec2(chance(c * 64 + ivec2(k, 1)), chance(c * 64 + ivec2(k, 2)))) * float(CELL);
                float turn = 6.2832 * chance(c * 64 + ivec2(k, 3));
                float bend = 1.6 * (chance(c * 64 + ivec2(k, 4)) - 0.5);
                float length_ = 14.0 + 26.0 * chance(c * 64 + ivec2(k, 5));
                // Bent like a bow: measure along the straight, and allow for the bend.
                vec2 d = vec2(cos(turn), sin(turn));
                vec2 q = fragCoord - a;
                float t = dot(q, d) / length_;
                if (t < 0.0 || t > 1.0) continue;
                float side = dot(q, vec2(-d.y, d.x)) - bend * length_ * 0.5 * t * (1.0 - t);
                much += (0.35 + 0.4 * chance(c * 64 + ivec2(k, 6))) * smoothstep(1.3, 0.2, abs(side));
            }
        }
    }
    much = 1.0 - exp(-0.8 * much);
    // Cloudy, as paper is when held against the light.
    float cloud = smoothNoise(fragCoord * 0.045) * 0.6 + smoothNoise(fragCoord * 0.11) * 0.4;
    float draws = clamp(0.62 * much + 0.38 * cloud, 0.0, 1.0);
    // Size (glue) in the paper closes it: silk paper hardly spreads, raw paper spreads far.
    float door = mix(0.10, 0.95, sizing) * mix(1.0, 1.7 - 1.4 * draws, fibre);
    float free = mix(0.92, 0.30, sizing) * mix(1.0, 0.45 + 0.75 * draws, fibre);
    fragColor = vec4(much, door, clamp(free, 0.02, 0.98), cloud);
}
