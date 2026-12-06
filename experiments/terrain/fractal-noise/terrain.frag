// Fractal noise terrain, the surface: the normal from the height function's
// slope (central differences, finer than the mesh, so small bumps shade
// even where the mesh cannot follow them), coloured by height and slope and
// lit by the sun and sky (../shared/land.glsl).

layout(location = 0) in vec2 vUV;
layout(location = 1) in vec3 vWorld;

void main() {
    float e = 1.0 / 800.0;
    float w = SIZE * e;
    vec3 n = normalize(vec3(terrainHeight(vUV - vec2(e, 0.0)) - terrainHeight(vUV + vec2(e, 0.0)), 2.0 * w,
        terrainHeight(vUV - vec2(0.0, e)) - terrainHeight(vUV + vec2(0.0, e))));
    vec3 col = lightLand(landColor(vWorld.y / (1.1 * height), n, 0.0), n);
    col = haze(col, normalize(vWorld - cameraPosition), length(vWorld - cameraPosition));
    fragColor = vec4(finish(col), 1.0);
}
