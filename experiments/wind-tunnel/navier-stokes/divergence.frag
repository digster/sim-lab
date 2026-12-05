// Grid Navier-Stokes, pass 2: how much more flows out of each cell than in.

void main() {
    ivec2 p = ivec2(fragCoord);
    float div = 0.5 * ((CELL(velocity, p + ivec2(1, 0)).x - CELL(velocity, p - ivec2(1, 0)).x)
        + (CELL(velocity, p + ivec2(0, 1)).y - CELL(velocity, p - ivec2(0, 1)).y));
    fragColor = vec4(wallCell(p) ? 0.0 : div, 0.0, 0.0, 1.0);
}
