// First pass of every step: where the pointer is on the sheet and where it was
// a step ago, in heights of the sheet, so that a stroke can be drawn between.
// Not pressed is written as -100. The buffer is small but has the pane's own
// proportions, which is how the pointer's place on the sheet can be told.

void main() {
    if (int(fragCoord.x) == 1) {
        // The texel beside it counts for how many steps it has been down.
        fragColor = iStep > 0 && iMouse.z > 0.5 ? vec4(texelFetch(hand, ivec2(1, 0), 0).x + 1.0) : vec4(0.0);
        return;
    }
    vec4 was = texelFetch(hand, ivec2(0), 0);
    vec2 now = iMouse.z > 0.5 ? toSheet(iMouse.xy, iResolution.xy) / SHEET.y : vec2(-100.0);
    vec2 last = iStep == 0 || was.x < -50.0 ? now : was.xy;
    fragColor = vec4(now, last);
}
