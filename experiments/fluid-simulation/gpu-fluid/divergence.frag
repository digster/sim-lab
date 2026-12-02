// Divergence of the velocity: how much more flows out of each cell than
// in. An incompressible fluid has none; the pressure solve removes it.

void main() {
    ivec2 p = ivec2(fragCoord);
    float div = 0.5 * ((CELL(velocity, p + ivec2(1, 0)).x - CELL(velocity, p - ivec2(1, 0)).x)
        + (CELL(velocity, p + ivec2(0, 1)).y - CELL(velocity, p - ivec2(0, 1)).y));
    fragColor = vec4(div, 0.0, 0.0, 1.0);
}
