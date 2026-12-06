// The sky behind the sandpile (a background stage).

void main() {
    vec3 d = cameraRay(fragCoord).dir;
    fragColor = vec4(finish(d.y < 0.0 ? vec3(0.32, 0.3, 0.29) * 0.7 : skyColor(d)), 1.0);
}
