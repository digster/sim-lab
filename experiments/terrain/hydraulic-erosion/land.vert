// Hydraulic erosion, the mesh: each vertex of the 256×256 grid sits on one
// cell, at the height of its ground plus its water, with the normal of that
// surface from the neighbouring cells.

layout(location = 0) out vec3 vWorld;
layout(location = 1) out vec3 vNormal;
layout(location = 2) out vec3 vCell;
layout(location = 3) out vec2 vUV;

#define TOP(c) (GROUND(clamp(c, ivec2(0), ivec2(N - 1))).x + GROUND(clamp(c, ivec2(0), ivec2(N - 1))).y)

void main() {
    ivec2 c = ivec2(uv * 255.0 + 0.5);
    vec4 g = GROUND(c);
    float cell = SIZE / 255.0;
    vec3 world = vec3(position.x, g.x + g.y, position.z);
    vNormal = normalize(vec3(TOP(c - ivec2(1, 0)) - TOP(c + ivec2(1, 0)), 2.0 * cell, TOP(c - ivec2(0, 1)) - TOP(c + ivec2(0, 1))));
    vCell = g.xyz;
    vWorld = world;
    vUV = uv;
    gl_Position = viewProjection * vec4(world, 1.0);
}
