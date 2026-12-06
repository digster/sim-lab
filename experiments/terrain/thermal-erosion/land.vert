// Thermal erosion, the mesh: each vertex of the 256×256 grid sits on one
// cell of the simulated heights (`land`), and its normal comes from the
// neighbouring cells' heights (central differences), so the surface is
// shaded smoothly between vertices.

layout(location = 0) out vec3 vWorld;
layout(location = 1) out vec3 vNormal;

#define H(c) texelFetch(land, clamp(c, ivec2(0), ivec2(255)), 0).x

void main() {
    ivec2 c = ivec2(uv * 255.0 + 0.5);
    float cell = SIZE / 255.0;
    vec3 world = vec3(position.x, H(c), position.z);
    vNormal = normalize(vec3(H(c - ivec2(1, 0)) - H(c + ivec2(1, 0)), 2.0 * cell, H(c - ivec2(0, 1)) - H(c + ivec2(0, 1))));
    vWorld = world;
    gl_Position = viewProjection * vec4(world, 1.0);
}
