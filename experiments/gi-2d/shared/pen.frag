// Where the pointer was this step (as a fraction of the pane) and whether
// it was pressed, for the next step's stroke (see scene.frag).

void main() {
    bool down = iMouse.z > 0.5 && iMouse.w > 0.5;
    fragColor = vec4(iMouse.xy / iResolution.xy, down ? 1.0 : 0.0, 0.0);
}
