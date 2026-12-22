// The sheet: always the same size inside, however large the pane, lying in its
// middle. So a wash behaves the same in a small window and on a large screen.

const vec2 SHEET = vec2(800.0, 500.0);

/** From a place in a pane to a place on the sheet, in its texels. */
vec2 toSheet(vec2 place, vec2 pane) {
    float s = 0.975 * min(pane.x / SHEET.x, pane.y / SHEET.y);
    return (place - 0.5 * pane) / s + 0.5 * SHEET;
}
/** How far outside the sheet a place is, in texels (below 0: inside). Handmade paper has a rough edge. */
float beyond(vec2 q) {
    vec2 d = abs(q - 0.5 * SHEET) - 0.5 * SHEET;
    return max(d.x, d.y) + 1.6 * smoothNoise(q * 0.13) + 0.8 * smoothNoise(q * 0.5);
}
/** The table it lies on, with the sheet's shadow. */
vec3 table(vec2 q) {
    vec3 wood = vec3(0.085, 0.09, 0.11) * (0.85 + 0.3 * smoothNoise(vec2(q.x * 0.01, q.y * 0.35)));
    return wood * (0.35 + 0.65 * smoothstep(0.0, 16.0, beyond(q + vec2(-3.0, 4.0))));
}
