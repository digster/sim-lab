// The buffer pass: prey (red) and predators (green) at every place, one step
// at a time (Rosenzweig and MacArthur's equations, with animals wandering):
//
//   ∂n/∂t = ∇²n + n (1 − n) − n p / (n + h)
//   ∂p/∂t = r ∇²p + 2 n p / (n + h) − d p
//
// Prey breed until the plain is full. Predators eat at most so fast, half as
// fast when there are only h prey, turn what they eat into twice as many of
// themselves, and die at a steady rate d. Runs `speed` times a frame.

const float DT = 0.16;

vec2 at(ivec2 p) {
    ivec2 size = textureSize(herd, 0);
    return texelFetch(herd, (p + size) % size, 0).rg;
}
// A hash on whole numbers, the same on every machine.
float hash(uvec2 v) {
    v = v * 1664525u + 1013904223u;
    v.x += v.y * 1664525u;
    v.y += v.x * 1664525u;
    v ^= v >> 16u;
    v.x += v.y * 1664525u;
    return float((v.x ^ (v.x >> 16u)) & 0xffffffu) / 16777216.0;
}
// How much a place can feed: hills are bare.
float pasture(vec2 pixel) {
    if (hills == 0) return 1.0;
    vec2 q = pixel / iResolution.y;
    float bare = 1.0;
    for (int i = 0; i < 9; i++) {
        vec2 c = vec2(hash(uvec2(i, 3)) * iResolution.x / iResolution.y, hash(uvec2(i, 8)));
        bare = min(bare, smoothstep(0.0, 0.03, distance(q, c) - 0.05 - 0.07 * hash(uvec2(i, 5))));
    }
    return mix(0.02, 1.0, bare);
}
vec2 initial(vec2 pixel) {
    vec2 res = iResolution.xy;
    float p = 0.0;
    if (seed == 0) p = step(distance(pixel, 0.5 * res), 7.0);
    else if (seed == 1) {
        for (int i = 0; i < 9; i++) p = max(p, step(distance(pixel, res * vec2(hash(uvec2(i, 21)), hash(uvec2(i, 34)))), 4.0 + 5.0 * hash(uvec2(i, 55))));
    } else {
        // Prey thin out to the right and predators upwards: spirals start where the two cross.
        return vec2(0.12 + 0.5 * pixel.x / res.x, 0.05 + 0.5 * pixel.y / res.y);
    }
    return vec2(1.0, 0.4 * p);
}
void main() {
    ivec2 c = ivec2(fragCoord);
    if (iStep == 0) {
        fragColor = vec4(initial(fragCoord), 0.0, 1.0);
        return;
    }
    vec2 s = at(c);
    vec2 lap = -s + 0.2 * (at(c + ivec2(1, 0)) + at(c - ivec2(1, 0)) + at(c + ivec2(0, 1)) + at(c - ivec2(0, 1)))
             + 0.05 * (at(c + ivec2(1, 1)) + at(c + ivec2(-1, 1)) + at(c + ivec2(1, -1)) + at(c - ivec2(1, 1)));
    lap *= 10.0 / 3.0; // those weights add up to three tenths of the true Laplacian's
    float eaten = s.x * s.y / (s.x + half_full);
    s.x += DT * (lap.x + s.x * (1.0 - s.x / pasture(fragCoord)) - eaten);
    s.y += DT * (roam * lap.y + 2.0 * eaten - death * s.y);
    if (iMouse.z > 0.5 && distance(fragCoord, iMouse.xy) < 7.0) s.y = 0.6;
    fragColor = vec4(clamp(s, vec2(0.0), vec2(2.0)), 0.0, 1.0);
}
