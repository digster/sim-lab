// Phase field, pass 2 of 2: Kobayashi's model of dendritic solidification
// (Physica D, 1993). The buffer `field` holds, per cell,
//
//   x  p, the phase: 0 water (or vapour), 1 ice, a smooth step between
//   y  T, the temperature, scaled so that melting is T = 1
//
// The phase relaxes towards ice where it is colder than melting and towards
// water where it is warmer, smoothed by the anisotropic stiffness (aniso.frag):
//
//   τ ∂p/∂t = ∂/∂y(ε ε' ∂p/∂x) − ∂/∂x(ε ε' ∂p/∂y) + ∇·(ε² ∇p)
//             + p (1 − p)(p − ½ + m(T)),     m(T) = (α/π) atan(γ (1 − T))
//
// Freezing releases latent heat, which warms the water around the crystal
// and has to diffuse away before it can freeze further:
//
//   ∂T/∂t = ∇²T + K ∂p/∂t
//
// A bump on the interface sticks out into colder water and sheds heat
// faster, so it grows faster: the front is unstable and grows fingers; the
// anisotropy picks six directions for the main arms; a little noise starts
// side branches. Explicit steps with Kobayashi's own parameters (τ =
// 0.0003, ε̄ = 0.01, Δx = 0.03, Δt = 0.0002, α = 0.9, γ = 10). The pointer
// plants a new seed.

#define F(c) texelFetch(field, clamp(c, ivec2(0), ivec2(iResolution.xy) - 1), 0)
#define A(c) texelFetch(aniso, clamp(c, ivec2(0), ivec2(iResolution.xy) - 1), 0)

const float TAU = 0.0003;
const float DX = 0.03;
const float DT = 0.0002;
const float ALPHA = 0.9;
const float GAMMA = 10.0;
const float PI = 3.14159265;

float rnd(vec2 p) {
    p = fract(p * vec2(123.34, 456.21) + float(iStep % 1024) * 0.113);
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

void main() {
    ivec2 c = ivec2(fragCoord);
    vec2 size = iResolution.xy;
    if (iStep == 0) {
        float seed = step(distance(fragCoord, size * 0.5), 5.0);
        fragColor = vec4(seed, 0.0, 0.0, 0.0);
        return;
    }
    vec4 s = F(c);
    float p = s.x;
    float T = s.y;
    ivec2 ex = ivec2(1, 0);
    ivec2 ey = ivec2(0, 1);
    // Laplacians (five-point).
    float lapP = (F(c + ex).x + F(c - ex).x + F(c + ey).x + F(c - ey).x - 4.0 * p) / (DX * DX);
    float lapT = (F(c + ex).y + F(c - ex).y + F(c + ey).y + F(c - ey).y - 4.0 * T) / (DX * DX);
    // The anisotropic terms.
    float term1 = (A(c + ey).y - A(c - ey).y) / (2.0 * DX);
    float term2 = -(A(c + ex).z - A(c - ex).z) / (2.0 * DX);
    float m = ALPHA / PI * atan(GAMMA * (1.0 - T));
    float chi = noiseAmount * (rnd(fragCoord) - 0.5);
    float dp = DT / TAU * (term1 + term2 + A(c).x * lapP + p * (1.0 - p) * (p - 0.5 + m + chi));
    float pNew = clamp(p + dp, 0.0, 1.0);
    float tNew = T + DT * lapT + latent * (pNew - p);
    // A new seed under the pointer.
    if (iMouse.z > 0.5 && iMouse.w > 0.5 && distance(fragCoord, iMouse.xy) < 4.0) {
        pNew = 1.0;
    }
    fragColor = vec4(pNew, tNew, 0.0, 0.0);
}
