// Draining film: the bubble's life, a 1×1 buffer pass run before the film.
//
//   x  seconds since this bubble was blown (0: blown this step)
//   y  seconds since it popped, or −1 while it is whole
//
// Each step it reads the film's thickness around the top (from the last
// step). Once that has drained below `popAt` nanometres, the film is "black"
// (too thin to reflect any colour) and fragile: the bubble pops. A moment
// later a new one is blown.

const float REBLOW = 1.2;

void main() {
    vec4 s = texelFetch(life, ivec2(0, 0), 0);
    float dt = clamp(iTimeDelta, 0.0, 1.0 / 30.0);
    if (iStep == 0) {
        fragColor = vec4(0.0, -1.0, 0.0, 0.0);
        return;
    }
    if (s.y >= 0.0) {
        // Popped: wait, then blow a new one.
        fragColor = s.y + dt > REBLOW ? vec4(0.0, -1.0, 0.0, 0.0) : vec4(s.x + dt, s.y + dt, 0.0, 0.0);
        return;
    }
    // The film's mean thickness in a ring just below the top (row 97% up).
    ivec2 size = textureSize(film, 0);
    float sum = 0.0;
    for (int i = 0; i < 16; i++) {
        sum += texelFetch(film, ivec2(i * size.x / 16, int(float(size.y) * 0.97)), 0).x;
    }
    float top = sum / 16.0 * 1000.0;
    // Give a new bubble a few seconds before it can pop.
    bool popped = s.x > 3.0 && top < popAt;
    fragColor = vec4(s.x + dt, popped ? 0.0 : -1.0, top, 0.0);
}
