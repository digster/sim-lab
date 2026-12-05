// The slope the lava flows down, shared by the simulation and the drawing
// (a GLSL library: Sim Lab puts it in front of every stage). The ground is
// a 20-unit square; `uv` runs 0..1 across it, as the grid mesh's uv and the
// buffers' coordinates do. It falls towards v = 0 along a winding channel
// between higher ground, with rough ridges.

const float SIZE = 20.0;
const int CELLS = 192;

float fbm(vec2 p) {
    return 0.5 * noise(p) + 0.25 * noise(p * 2.03) + 0.125 * noise(p * 4.01);
}

// The channel's centre line at height v across the square.
float channelX(float v) {
    return 0.5 + 0.12 * sin(v * 7.0 + 1.0);
}

float ground(vec2 uv) {
    float fall = 3.5 * uv.y;
    float channel = -0.6 * exp(-pow((uv.x - channelX(uv.y)) / 0.12, 2.0));
    float sides = 1.2 * smoothstep(0.2, 0.42, abs(uv.x - channelX(uv.y)));
    return fall + channel + sides + 0.3 * fbm(uv * 7.0) + 0.06 * fbm(uv * 25.0);
}

// The vent, near the top of the channel.
vec2 ventUV() {
    return vec2(channelX(0.9), 0.9);
}
