// Where the before/after divider is, as a fraction of the pane's width:
// halfway at first, then wherever the pointer was last pressed.

void main() {
    if (iStep == 0) {
        fragColor = vec4(0.5, 0.0, 0.0, 1.0);
        return;
    }
    vec4 last = texelFetch(divider, ivec2(0), 0);
    if (iMouse.z > 0.5 && iMouse.w > 0.5) {
        last.x = clamp(iMouse.x / iResolution.x, 0.0, 1.0);
    }
    fragColor = last;
}
