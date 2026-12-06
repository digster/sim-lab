// The sky behind the terrain meshes (a background stage).

void main() {
    vec3 d = cameraRay(fragCoord).dir;
    vec3 col = skyColor(d) + vec3(1.0, 0.9, 0.7) * 0.6 * pow(max(dot(d, sunDirection()), 0.0), 64.0);
    fragColor = vec4(finish(col), 1.0);
}
