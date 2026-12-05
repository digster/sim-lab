// Grid Navier-Stokes, smoke: a rake of thin streams released at the inlet
// (every 12 cells), carried by the flow at twice the grid's resolution,
// as smoke wires are in a real wind tunnel.

void main() {
    vec2 res = iResolution.xy;
    vec2 uv = fragCoord / res;
    vec2 v = texture(projected, uv).xy * (res / vec2(textureSize(projected, 0)));
    float smoke = iStep == 0 ? 0.0 : texture(streaks, (fragCoord - v) / res).x * 0.9985;
    float cellY = uv.y * float(CELLS.y);
    if (uv.x < 0.012 && abs(fract(cellY / 12.0) - 0.5) < 0.1) {
        smoke = 1.0;
    }
    if (wallCell(ivec2(uv * vec2(CELLS)))) {
        smoke = 0.0;
    }
    fragColor = vec4(smoke, 0.0, 0.0, 1.0);
}
