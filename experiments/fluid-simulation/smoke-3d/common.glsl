// What every 3D Smoke pass shares: a 64³ volume stored in a 2D buffer (an
// "atlas" of 64 slices, 8 × 8 tiles of 64 × 64 texels, 512 × 512 in all),
// reading voxels exactly or trilinearly, the light, and the smoke sources.
//
// Units: lengths in voxels, time in seconds; one step is 1/60 s.

const int N = 64;
const int TILES = 8;
const float ATLAS = 512.0;
const float DT = 1.0 / 60.0;

// The atlas texel holding voxel c, and the voxel a texel holds.
ivec2 atlasTexel(ivec3 c) {
    return ivec2((c.z % TILES) * N + c.x, (c.z / TILES) * N + c.y);
}

ivec3 voxelOf(vec2 pixel) {
    ivec2 t = ivec2(pixel);
    return ivec3(t.x % N, t.y % N, (t.y / N) * TILES + t.x / N);
}

// One voxel exactly; outside the volume, the nearest voxel at its edge
// (walls and the floor then act as mirrors for differences: zero gradient).
#define FETCH(buf, c) texelFetch(buf, atlasTexel(clamp(c, ivec3(0), ivec3(N - 1))), 0)

// Trilinear reads at a point in voxel units (voxel i's centre at i + 0.5):
// the hardware filters bilinearly within a slice, and two slices are
// blended by hand. The point is kept half a texel inside its tile, so the
// filter never reaches into the neighbouring slice.
struct Slices {
    vec2 a;
    vec2 b;
    float f;
};

Slices slices(vec3 p) {
    vec3 q = clamp(p, vec3(0.5), vec3(float(N) - 0.5));
    float z = q.z - 0.5;
    float k0 = floor(z);
    float k1 = min(k0 + 1.0, float(N - 1));
    vec2 t0 = vec2(mod(k0, float(TILES)), floor(k0 / float(TILES))) * float(N);
    vec2 t1 = vec2(mod(k1, float(TILES)), floor(k1 / float(TILES))) * float(N);
    return Slices((t0 + q.xy) / ATLAS, (t1 + q.xy) / ATLAS, z - k0);
}

#define SAMPLE(buf, s) mix(textureLod(buf, (s).a, 0.0), textureLod(buf, (s).b, 0.0), (s).f)

// Towards the light, in the volume's frame (y up).
const vec3 LIGHT = vec3(-0.5145, 0.7717, 0.3735); // normalize(-0.6, 0.9, 0.4)

float hash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
}

// The smoke source at voxel p and time t: the push it gives (xyz), and how
// strongly it makes smoke (w; heat is capped at 1). 0: a rising plume;
// 1: two jets meeting; 2: puffs whose edges roll up (towards vortex rings,
// coarse at this resolution).
vec4 source(vec3 p, float t, int kind) {
    if (kind == 1) {
        float a = 1.0 - smoothstep(3.0, 5.0, length(p - vec3(12.0, 12.0, 32.0)));
        float b = 1.0 - smoothstep(3.0, 5.0, length(p - vec3(52.0, 12.0, 32.0)));
        vec3 push = a * vec3(45.0, 30.0, 4.0) + b * vec3(-45.0, 30.0, -4.0);
        return vec4(push, max(a, b));
    }
    float amount = 1.0 - smoothstep(4.0, 6.5, length(p - vec3(32.0, 7.0, 32.0)));
    if (kind == 2) {
        // A short, hard push (0.15 s) every 2.5 s: the slug of smoke shears
        // against the still air around it and its edge rolls up into a ring.
        bool on = fract(t / 2.5) < 0.06;
        // (Four times the usual smoke, so a brief puff is still visible.)
        return on ? vec4(0.0, 160.0 * amount, 0.0, 4.0 * amount) : vec4(0.0);
    }
    // A plume whose strength flickers and whose push wanders slowly from
    // side to side, as a real fire's does: a perfectly steady source rises
    // as a smooth column.
    float flicker = 0.6 + 0.25 * sin(3.1 * t) + 0.15 * sin(7.3 * t + 1.0);
    vec3 push = vec3(12.0 * sin(0.9 * t), 25.0, 12.0 * cos(1.3 * t));
    return vec4(push * amount, amount * flicker);
}
