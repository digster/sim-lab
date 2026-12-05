// Grid Navier-Stokes, pass 1: the velocity carried along by itself
// (semi-Lagrangian advection) and the tunnel's boundaries: air comes in on
// the left at the wind speed, leaves freely on the right, slides along the
// top and bottom, and stops at walls. There is no explicit viscosity: the
// advection's interpolation smooths the flow a little every step, and that
// numerical diffusion acts as one. (Vorticity confinement, which GPU Fluid
// uses to keep swirls alive, made this open tunnel blow up within seconds
// even when weak, so it is left out.)

void main() {
    ivec2 p = ivec2(fragCoord);
    vec2 res = iResolution.xy;
    if (iStep == 0) {
        fragColor = vec4(wallCell(p) ? vec2(0.0) : vec2(wind, 0.0), 0.0, 1.0);
        return;
    }
    vec2 here = texelFetch(projected, p, 0).xy;
    vec2 v = texture(projected, (fragCoord - here) / res).xy;
    if (p.x == 0) {
        v = vec2(wind, 0.0);
    } else if (p.x == int(res.x) - 1) {
        v = CELL(projected, p - ivec2(1, 0)).xy;
    }
    if (p.y == 0 || p.y == int(res.y) - 1) {
        v.y = 0.0;
    }
    if (wallCell(p)) {
        v = vec2(0.0);
    }
    fragColor = vec4(v, 0.0, 1.0);
}
