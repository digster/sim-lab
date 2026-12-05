// Helpers every pass of the grid solver uses (a GLSL library, put in front
// of each .frag). Velocities are in cells per step on the 400×160 grid.

#define CELL(buffer, p) texelFetch(buffer, clamp((p), ivec2(0), textureSize(buffer, 0) - 1), 0)

// A wall cell: the obstacle, or a painted wall.
bool wallCell(ivec2 c) {
    vec2 p = cellCentre(c);
    return solid(p) || texelFetch(walls, clamp(wallTexel(p, textureSize(walls, 0)), ivec2(0), textureSize(walls, 0) - 1), 0).x > 0.5;
}

float curlAt(ivec2 p) {
    return 0.5 * ((CELL(projected, p + ivec2(1, 0)).y - CELL(projected, p - ivec2(1, 0)).y)
        - (CELL(projected, p + ivec2(0, 1)).x - CELL(projected, p - ivec2(0, 1)).x));
}
