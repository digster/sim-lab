// Thermal erosion, the surface: coloured by height and slope and lit as in
// ../shared/land.glsl. Slopes at the angle of repose (scree) read as rock
// below the snow line; flatter land as grass and dirt.

layout(location = 0) in vec3 vWorld;
layout(location = 1) in vec3 vNormal;

void main() {
    vec3 n = normalize(vNormal);
    vec3 col = lightLand(landColor(vWorld.y / PEAK, n, 0.0), n);
    col = haze(col, normalize(vWorld - cameraPosition), length(vWorld - cameraPosition));
    fragColor = vec4(finish(col), 1.0);
}
