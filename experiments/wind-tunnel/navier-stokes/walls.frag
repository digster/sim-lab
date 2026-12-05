// Painted walls: drag on the tunnel to draw walls, hold Shift while
// dragging to erase. The buffer is half the pane's resolution (see
// wallTexel in ../shared/tunnel.glsl for why).

void main() {
    float here = iStep == 0 ? 0.0 : texelFetch(walls, ivec2(fragCoord), 0).x;
    if (iMouse.z > 0.5 && iMouse.w > 0.5) {
        float radius = 0.012 * iResolution.y;
        if (distance(fragCoord, iMouse.xy) < radius) {
            here = keyDown(KEY_SHIFT) ? 0.0 : 1.0;
        }
    }
    fragColor = vec4(here, 0.0, 0.0, 1.0);
}
