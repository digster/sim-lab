// Helpers every pass of the GPU fluid uses. Sim Lab puts this file in
// front of each .frag the manifest lists (a .glsl library).
//
// Units: the simulation grid (velocity, divergence, pressure, projected)
// has one cell per texel, velocities are in cells per step, and one step
// is one run of every buffer pass. The dye buffer is finer; dye.frag
// converts.

// A cell of a simulation buffer, clamped at the walls. A macro, because a
// buffer (a sampler2D) cannot be passed to a function here.
#define CELL(buffer, p) texelFetch(buffer, clamp((p), ivec2(0), textureSize(buffer, 0) - 1), 0)

// Vorticity (the curl of the velocity, a scalar in 2D) of the
// divergence-free velocity at cell p.
float curlAt(ivec2 p) {
    return 0.5 * ((CELL(projected, p + ivec2(1, 0)).y - CELL(projected, p - ivec2(1, 0)).y)
        - (CELL(projected, p + ivec2(0, 1)).x - CELL(projected, p - ivec2(0, 1)).x));
}

// A saturated colour from a hue in 0..1.
vec3 hue(float h) {
    return clamp(abs(fract(h + vec3(0.0, 2.0, 1.0) / 3.0) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
}

// The two ambient jets: where they are (in 0..1 of the box), which way
// they push, and their colour, at time t.
void jet(int i, float t, out vec2 at, out vec2 dir, out vec3 colour) {
    float side = i == 0 ? -1.0 : 1.0;
    at = vec2(0.5 + side * 0.3, 0.06);
    float angle = 1.5708 - side * 0.35 + 0.45 * sin(t * 0.6 + side * 1.7);
    dir = vec2(cos(angle), sin(angle));
    colour = hue(fract(t * 0.04 + (i == 0 ? 0.0 : 0.5)));
}
