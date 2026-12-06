// Fractal noise terrain, the mesh: each vertex of the 400×400 grid lifted
// to the height function's value (noise.glsl).

layout(location = 0) out vec2 vUV;
layout(location = 1) out vec3 vWorld;

void main() {
    vec3 world = vec3(position.x, terrainHeight(uv), position.z);
    vUV = uv;
    vWorld = world;
    gl_Position = viewProjection * vec4(world, 1.0);
}
