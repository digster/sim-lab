// Radiance Cascades (Sannikov, 2023): where each cascade keeps its probes,
// directions and interval, and how one cascade reads the one above.
//
// Cascade k has probes every b = 2^(k+1) texels, each with b² = 4^(k+1)
// directions, and traces only an interval of distance:
//   k = 0: 0–2 texels, k = 1: 2–10, k = 2: 10–42, k = 3: 42–170,
//   k = 4: from 170 to wherever the ray ends.
// Each level up, probes are twice as far apart, have four times as many
// directions and look four times as far: near a probe, light changes fast
// with position but slowly with direction; far away, the reverse (the
// "penumbra condition"). Every cascade fits a texture the size of the
// scene: probe p's directions fill the b×b block of texels at p·b.

int blockSize(int k) {
    return 2 << k;
}

float intervalStart(int k) {
    return 2.0 * (float(1 << (2 * k)) - 1.0) / 3.0;
}

float intervalEnd(int k) {
    return k >= 4 ? 1e6 : 2.0 * (float(1 << (2 * k + 2)) - 1.0) / 3.0;
}

// The direction (index and unit vector) a texel of cascade k stands for,
// and the centre of its probe.
int directionIndex(int k, ivec2 texel) {
    int b = blockSize(k);
    ivec2 local = texel % ivec2(b);
    return local.y * b + local.x;
}

vec2 directionOf(int k, int index) {
    int b = blockSize(k);
    float a = TAU * (float(index) + 0.5) / float(b * b);
    return vec2(cos(a), sin(a));
}

vec2 probeCentre(int k, ivec2 texel) {
    int b = blockSize(k);
    return (vec2(texel / ivec2(b)) + 0.5) * float(b);
}

// The light along this texel's direction within its cascade's interval
// (rgb), and whether the interval was clear (a = 1) or blocked (a = 0).
vec4 intervalRadiance(int k, ivec2 texel) {
    vec2 origin = probeCentre(k, texel);
    vec2 dir = directionOf(k, directionIndex(k, texel));
    return traceField(origin, dir, intervalStart(k), intervalEnd(k));
}

// The i-th of the 16 texels of cascade k + 1 to merge into this texel
// (4 neighbouring probes × the 4 directions that split this one), and its
// weight (bilinear between the probes, times 1/4 for the directions).
ivec2 upperTexel(int k, ivec2 texel, int i, out float weight) {
    int b = blockSize(k);
    int up = b * 2;
    ivec2 grid = textureSize(scene, 0) / ivec2(up);
    vec2 f = probeCentre(k, texel) / float(up) - 0.5;
    ivec2 q0 = ivec2(floor(f));
    vec2 w = f - vec2(q0);
    int corner = i / 4;
    ivec2 offset = ivec2(corner % 2, corner / 2);
    ivec2 q = clamp(q0 + offset, ivec2(0), grid - 1);
    weight = (offset.x == 1 ? w.x : 1.0 - w.x) * (offset.y == 1 ? w.y : 1.0 - w.y) * 0.25;
    int j = directionIndex(k, texel) * 4 + i % 4;
    return q * up + ivec2(j % up, j / up);
}
