// Grid Navier-Stokes, the picture: the tunnel fitted into the pane, showing
// the smoke, the speed, the pressure or the vorticity, with the obstacle and
// painted walls in grey.

void main() {
    bool inTunnel;
    vec2 p = tunnelAt(fragCoord, inTunnel);
    if (!inTunnel) {
        fragColor = vec4(BACKGROUND, 1.0);
        return;
    }
    vec2 uv = p / TUNNEL;
    ivec2 c = ivec2(uv * vec2(CELLS));
    if (wallCell(c)) {
        fragColor = vec4(OBSTACLE_COLOR, 1.0);
        return;
    }
    vec2 v = texture(projected, uv).xy;
    vec3 col;
    if (view == 1) {
        col = ramp(length(v) / (2.0 * wind));
    } else if (view == 2) {
        col = diverging(texture(pressure, uv).x / (wind * 6.0));
    } else if (view == 3) {
        col = diverging(-curlAt(c) / (wind * 0.15));
    } else {
        float s = texture(streaks, uv).x;
        col = mix(vec3(0.03, 0.04, 0.07), vec3(0.95, 0.97, 1.0), clamp(s, 0.0, 1.0));
    }
    fragColor = vec4(col, 1.0);
}
