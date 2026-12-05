// Phase field, pass 1 of 2: the anisotropy at each cell, from the phase
// field's gradient (buffer `aniso`: ε², ε ε' ∂p/∂x, ε ε' ∂p/∂y).
//
// The interface's direction is θ = atan2(∂p/∂y, ∂p/∂x). Its stiffness
// depends on that direction with the crystal's symmetry:
//     ε(θ) = ε̄ (1 + δ cos(j (θ − θ₀))),   ε'(θ) = −ε̄ j δ sin(j (θ − θ₀))
// with j = 6 for ice (or 4 for a cubic crystal). Directions where ε is
// largest grow fastest, which is what makes six arms.

#define P(c) texelFetch(field, clamp(c, ivec2(0), ivec2(iResolution.xy) - 1), 0).x

const float EPSILON = 0.01;
const float DX = 0.03;

void main() {
    ivec2 c = ivec2(fragCoord);
    float px = (P(c + ivec2(1, 0)) - P(c - ivec2(1, 0))) / (2.0 * DX);
    float py = (P(c + ivec2(0, 1)) - P(c - ivec2(0, 1))) / (2.0 * DX);
    float j = symmetry == 0 ? 6.0 : 4.0;
    float theta = atan(py, px);
    float eps = EPSILON * (1.0 + anisotropy * cos(j * (theta - 0.2)));
    float deps = -EPSILON * j * anisotropy * sin(j * (theta - 0.2));
    fragColor = vec4(eps * eps, eps * deps * px, eps * deps * py, 0.0);
}
