// Flowing lava, the sky behind the ground: dusk, deep blue overhead and a
// warm glow low down.

void main() {
    Ray r = cameraRay(fragCoord);
    vec3 col = mix(vec3(0.1, 0.06, 0.045), vec3(0.015, 0.02, 0.05), smoothstep(-0.05, 0.4, r.dir.y));
    fragColor = vec4(finish(col), 1.0);
}
