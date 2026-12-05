// Lattice Boltzmann, the picture: smoke, speed, pressure (in a lattice gas,
// p = ρ/3, so density shows it) or vorticity, with walls in grey.

void main() {
    bool inTunnel;
    vec2 p = tunnelAt(fragCoord, inTunnel);
    if (!inTunnel) {
        fragColor = vec4(BACKGROUND, 1.0);
        return;
    }
    vec2 uv = p / TUNNEL;
    ivec2 c = clamp(ivec2(uv * vec2(CELLS)), ivec2(0), CELLS - 1);
    if (wallCell(c)) {
        fragColor = vec4(OBSTACLE_COLOR, 1.0);
        return;
    }
    vec4 node = texelFetch(f2, c, 0);
    vec3 col;
    if (view == 1) {
        col = ramp(length(node.zw) / (2.0 * U_IN));
    } else if (view == 2) {
        col = diverging((node.y - 1.0) / (U_IN * U_IN * 3.0));
    } else if (view == 3) {
        col = diverging(-curlAt(c) / (U_IN * 0.15));
    } else {
        float s = texture(streaks, uv).x;
        col = mix(vec3(0.03, 0.04, 0.07), vec3(0.95, 0.97, 1.0), clamp(s, 0.0, 1.0));
    }
    fragColor = vec4(col, 1.0);
}
