// The sandpile mesh: a vertex on each cell at the sand's height, with the
// normal from the neighbouring heights.

layout(location = 0) out vec3 vWorld;
layout(location = 1) out vec3 vNormal;
layout(location = 2) out vec3 vCell;

#define H(c) PILE(c).x

void main() {
    ivec2 c = ivec2(uv * 255.0 + 0.5);
    float cell = SIZE / 255.0;
    vec4 s = PILE(c);
    vec3 world = vec3(position.x, s.x, position.z);
    vNormal = normalize(vec3(H(c - ivec2(1, 0)) - H(c + ivec2(1, 0)), 2.0 * cell, H(c - ivec2(0, 1)) - H(c + ivec2(0, 1))));
    vCell = s.xyz;
    vWorld = world;
    gl_Position = viewProjection * vec4(world, 1.0);
}
