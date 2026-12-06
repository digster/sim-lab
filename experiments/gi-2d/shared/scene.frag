// The scene (see gi.glsl): the starting picture, then whatever you paint.
// Pressing draws a stroke of the chosen brush from where the pointer was
// last step (the `pen` buffer, listed after this one so it still holds the
// last step's position) to where it is now, so fast strokes have no gaps.

void main() {
    ivec2 c = ivec2(fragCoord);
    if (iStep == 0) {
        fragColor = startingScene(fragCoord / iResolution.y, iResolution.x / iResolution.y);
        return;
    }
    vec4 s = SCENE(c);
    vec4 last = texelFetch(pen, ivec2(0), 0);
    if (iMouse.z > 0.5 && iMouse.w > 0.5) {
        vec2 now = iMouse.xy;
        vec2 before = last.z > 0.5 ? last.xy * iResolution.xy : now;
        if (segmentDistance(fragCoord, before, now) < brushSize * 0.5) {
            if (brush == 0) {
                s = vec4(hueColour(hue) * intensity, 1.0);
            } else if (brush == 1) {
                s = vec4(0.0, 0.0, 0.0, 1.0);
            } else {
                s = vec4(0.0);
            }
        }
    }
    fragColor = s;
}
