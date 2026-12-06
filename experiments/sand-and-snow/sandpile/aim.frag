// Where sand pours, worked out once per step in a 1×1 buffer (`aim`): the
// point of the sand or floor under the pointer while it is pressed, or the
// spout above the middle of the square otherwise. (u, v, pressed, 0).

void main() {
    fragColor = vec4(0.5, 0.5, 0.0, 0.0);
    if (iMouse.z < 0.5 || iMouse.w < 0.5) {
        return;
    }
    Ray r = cameraRay(iMouse.xy);
    float t = 0.0;
    for (int i = 0; i < 400; i++) {
        vec3 p = r.origin + r.dir * t;
        vec2 uv = p.xz / SIZE + 0.5;
        if (all(greaterThanEqual(uv, vec2(0.0))) && all(lessThanEqual(uv, vec2(1.0))) && p.y < surfaceAt(uv)) {
            fragColor = vec4(uv, 1.0, 0.0);
            return;
        }
        t += 0.02;
    }
}
