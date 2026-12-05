// Flowing lava, the mesh: the ground lifted by the lava on it, read from the
// simulation at the vertex's uv (a vertex stage samples with textureLod).

layout(location = 0) out vec2 vUV;
layout(location = 1) out vec3 vWorld;

void main() {
    float lavaDepth = textureLod(lava, uv, 0.0).x;
    vec3 world = vec3(position.x, ground(uv) + lavaDepth, position.z);
    vUV = uv;
    vWorld = world;
    gl_Position = viewProjection * vec4(world, 1.0);
}
