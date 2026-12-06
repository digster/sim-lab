// The point of the land under the pointer, worked out once per step in a
// 1×1 buffer (`aim`) so the simulation's passes need not each march a ray
// for every cell: (u, v, 1, 0) while the pointer is pressed on the land,
// (−1, −1, 0, 0) otherwise. Each algorithm defines `surfaceAt(uv)`, the
// height of what the ray can hit, in a library listed before this file.
//
// In a buffer pass, iResolution is the buffer's size (1×1 here) and iMouse
// is in its texels, so cameraRay(iMouse.xy) is the ray through the pointer.

void main() {
    fragColor = vec4(-1.0, -1.0, 0.0, 0.0);
    if (iMouse.z < 0.5 || iMouse.w < 0.5) {
        return;
    }
    Ray r = cameraRay(iMouse.xy);
    float t = 0.0;
    for (int i = 0; i < 600; i++) {
        vec3 p = r.origin + r.dir * t;
        vec2 uv = p.xz / SIZE + 0.5;
        if (all(greaterThanEqual(uv, vec2(0.0))) && all(lessThanEqual(uv, vec2(1.0))) && p.y < surfaceAt(uv)) {
            fragColor = vec4(uv, 1.0, 0.0);
            return;
        }
        t += 0.08;
    }
}
