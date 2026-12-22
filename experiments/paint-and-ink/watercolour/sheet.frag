// The paper: its height (x) and slope (y, z), worked out once and handed on
// from step to step.

void main() {
    vec4 s = texelFetch(sheet, ivec2(fragCoord), 0);
    if (iStep == 0) {
        vec2 at = fragCoord * PAPER;
        s.x = paperHeight(at);
        s.y = 0.5 * (paperHeight(at + vec2(PAPER, 0.0)) - paperHeight(at - vec2(PAPER, 0.0)));
        s.z = 0.5 * (paperHeight(at + vec2(0.0, PAPER)) - paperHeight(at - vec2(0.0, PAPER)));
    }
    fragColor = s;
}
