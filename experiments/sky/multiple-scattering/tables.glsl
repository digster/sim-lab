// Hillaire's lookup tables (2020): how they are indexed, and reading them.
//
// - transmittance (256×64): how much sunlight survives from a point at
//   height h, looking in a direction at cos-zenith μ, to the top of the
//   atmosphere (0 where the Earth is in the way). x = μ mapped to 0..1,
//   y = √(h / 100 km) (finer near the ground).
// - multiscatter (32×32): Ψ, the light scattered two or more times that
//   reaches a point at height h when the sun is at cos-zenith μs, per unit
//   of scattering coefficient. x = μs mapped to 0..1, y = h / 100 km.
// - skyview (192×108): the sky's radiance seen from the observer, by
//   azimuth from the sun (x, 0..π: the sky is symmetric about the sun's
//   vertical plane) and elevation (y, squeezed towards the horizon, where
//   the sky changes fastest).

const float ATMOSPHERE = R_TOP - R_GROUND;

vec2 transmittanceUV(float h, float mu) {
    return vec2(mu * 0.5 + 0.5, sqrt(clamp(h / ATMOSPHERE, 0.0, 1.0)));
}

// Transmittance from point p (metres from Earth's centre) along dir to space.
vec3 transmittanceToSpace(vec3 p, vec3 dir) {
    float r = length(p);
    return textureLod(transmittance, transmittanceUV(r - R_GROUND, dot(p / r, dir)), 0.0).rgb;
}

vec3 multipleScattering(vec3 p, vec3 sun) {
    float r = length(p);
    vec2 uv = vec2(dot(p / r, sun) * 0.5 + 0.5, clamp((r - R_GROUND) / ATMOSPHERE, 0.0, 1.0));
    return textureLod(multiscatter, uv, 0.0).rgb;
}

// Elevation (radians) to the sky-view table's y, and back.
float elevationToV(float e) {
    float v = sqrt(abs(e) / (PI / 2.0));
    return 0.5 + 0.5 * sign(e) * v;
}

float vToElevation(float v) {
    float s = (v - 0.5) * 2.0;
    return sign(s) * s * s * PI / 2.0;
}
