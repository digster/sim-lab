// The buffer pass: one step of the Gray-Scott equations (Pearson 1993) on
// the buffer `chem` (U in red, V in green). Runs `speed` times per frame.
//
//   ∂U/∂t = Du ∇²U − U·V² + F·(1 − U)
//   ∂V/∂t = Dv ∇²V + U·V² − (F + k)·V
//
// U·V² is the reaction (one U and two V make three V); F feeds U in from
// outside and drains both; k removes V. U spreads twice as fast as V
// (Du = 1, Dv = 0.5): the difference in diffusion rates is what lets
// patterns form (Turing 1952). Explicit Euler steps with dt = 1, and a
// nine-point Laplacian (Karl Sims's weights). See README.md.

const float DU = 1.0;
const float DV = 0.5;
const float DT = 1.0;

vec2 at(ivec2 p) {
    // The buffer wraps: the simulation lives on a torus.
    ivec2 size = textureSize(chem, 0);
    return texelFetch(chem, (p + size) % size, 0).rg;
}

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

// The starting state: U = 1 everywhere, with some V to start the reaction.
vec2 initial(vec2 pixel) {
    vec2 res = iResolution.xy;
    float v = 0.0;
    if (seed == 0) {
        // A few dozen random square patches.
        for (int i = 0; i < 40; i++) {
            vec2 c = vec2(hash(vec2(float(i), 1.7)), hash(vec2(float(i), 9.1))) * res;
            vec2 d = abs(pixel - c);
            v = max(v, step(max(d.x, d.y), 4.0 + 6.0 * hash(vec2(float(i), 4.3))));
        }
    } else if (seed == 1) {
        vec2 d = abs(pixel - 0.5 * res);
        v = step(max(d.x, d.y), 10.0);
    } else {
        v = step(0.8, hash(floor(pixel / 3.0)));
    }
    return vec2(1.0 - 0.5 * v, 0.25 * v);
}

void main() {
    ivec2 p = ivec2(fragCoord);
    if (iStep == 0) {
        fragColor = vec4(initial(fragCoord), 0.0, 1.0);
        return;
    }
    vec2 c = at(p);
    // Laplacian: −1 at the centre, 0.2 to each side, 0.05 to each corner.
    vec2 lap = -c
        + 0.2 * (at(p + ivec2(1, 0)) + at(p - ivec2(1, 0)) + at(p + ivec2(0, 1)) + at(p - ivec2(0, 1)))
        + 0.05 * (at(p + ivec2(1, 1)) + at(p + ivec2(-1, 1)) + at(p + ivec2(1, -1)) + at(p - ivec2(1, 1)));
    float u = c.x;
    float v = c.y;
    float reaction = u * v * v;
    u += DT * (DU * lap.x - reaction + feed * (1.0 - u));
    v += DT * (DV * lap.y + reaction - (feed + kill) * v);
    // The pointer adds V in a small disc while pressed.
    if (iMouse.z > 0.5 && distance(fragCoord, iMouse.xy) < 6.0) {
        v = 0.5;
        u = 0.5;
    }
    fragColor = vec4(clamp(u, 0.0, 1.0), clamp(v, 0.0, 1.0), 0.0, 1.0);
}
