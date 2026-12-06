// What every Sky and Atmosphere algorithm shares: Earth and its air, the
// sun, the view from the ground, and the tone curve.
//
// The atmosphere is a shell from the ground (6360 km from Earth's centre)
// to 100 km up, holding three things that scatter or absorb sunlight, each
// thinning with height (values from Hillaire 2020, after Bruneton and
// Neyret 2008):
// - air molecules (Rayleigh scattering, ∝ 1/λ⁴, so blue scatters about
//   five times more than red): density e^(−h / 8 km);
// - aerosols, dust and droplets (Mie scattering, nearly the same for all
//   colours and strongly forward): density e^(−h / 1.2 km), scaled by
//   `haze`;
// - ozone, which absorbs (orange more than blue): a layer 30 km thick
//   centred 25 km up.
// Lengths are in metres. The observer stands on the ground at the pole of
// a spherical Earth (x = z = 0); only the camera's direction is used.

const float PI = 3.14159265;
const float R_GROUND = 6360e3;
const float R_TOP = 6460e3;
const vec3 RAYLEIGH = vec3(5.802e-6, 13.558e-6, 33.1e-6);
const float RAYLEIGH_HEIGHT = 8e3;
const float MIE_SCATTER = 3.996e-6;
const float MIE_ABSORB = 4.4e-6;
const float MIE_HEIGHT = 1.2e3;
const vec3 OZONE = vec3(0.650e-6, 1.881e-6, 0.085e-6);
// Sunlight above the atmosphere (white: the sun's colour is what the air
// leaves of it), and the sun's angular radius (0.27°).
const float SUN_IRRADIANCE = 20.0;
const float SUN_RADIUS = 0.00465;

// Where the observer is: 2 m above the ground.
vec3 observer() {
    return vec3(0.0, R_GROUND + 2.0, 0.0);
}

// The direction of the pixel's view (the orbit camera's direction; its
// position does not matter).
vec3 viewDirection(vec2 pixel) {
    vec2 ndc = pixel / iResolution.xy * 2.0 - 1.0;
    vec4 far = inverseViewProjection * vec4(ndc, 1.0, 1.0);
    return normalize(far.xyz / far.w - cameraPosition);
}

// Towards the sun: `sunElevation` degrees above the horizon, `sunAzimuth`
// degrees round from straight ahead of the starting camera (−z).
vec3 sunDirection() {
    float e = radians(sunElevation);
    float a = radians(sunAzimuth);
    return vec3(sin(a) * cos(e), sin(e), -cos(a) * cos(e));
}

// Distances along a ray to a sphere centred on Earth's centre (x: enter,
// y: leave), or (−1, −1) if it misses.
vec2 raySphere(vec3 ro, vec3 rd, float r) {
    float b = dot(ro, rd);
    float c = dot(ro, ro) - r * r;
    float h = b * b - c;
    if (h < 0.0) {
        return vec2(-1.0);
    }
    h = sqrt(h);
    return vec2(-b - h, -b + h);
}

// Densities (relative to sea level) of air, aerosols and ozone at height h.
vec3 densities(float h) {
    return vec3(exp(-h / RAYLEIGH_HEIGHT), exp(-h / MIE_HEIGHT), max(0.0, 1.0 - abs(h - 25e3) / 15e3));
}

// Scattering and extinction coefficients at height h (per metre).
vec3 rayleighScatter(float h) {
    return RAYLEIGH * densities(h).x;
}

float mieScatter(float h) {
    return MIE_SCATTER * haze * densities(h).y;
}

vec3 extinction(float h, bool ozone) {
    vec3 d = densities(h);
    return RAYLEIGH * d.x + vec3((MIE_SCATTER + MIE_ABSORB) * haze * d.y) + (ozone ? OZONE * d.z : vec3(0.0));
}

// Phase functions: how much of the light is scattered at angle θ (cos θ =
// mu). Rayleigh: (3/16π)(1 + μ²). Mie: Cornette-Shanks, forward-peaked
// (g = 0.8).
float rayleighPhase(float mu) {
    return 3.0 / (16.0 * PI) * (1.0 + mu * mu);
}

float miePhase(float mu) {
    const float g = 0.8;
    float k = 3.0 / (8.0 * PI) * (1.0 - g * g) / (2.0 + g * g);
    return k * (1.0 + mu * mu) / pow(1.0 + g * g - 2.0 * g * mu, 1.5);
}

// The sun's disk, seen through transmittance `t`, softened at its edge.
vec3 sunDisk(vec3 dir, vec3 t) {
    float angle = acos(clamp(dot(dir, sunDirection()), -1.0, 1.0));
    float disk = smoothstep(SUN_RADIUS, SUN_RADIUS * 0.8, angle);
    // Radiance = irradiance / the disk's solid angle (π r²).
    return t * disk * SUN_IRRADIANCE / (PI * SUN_RADIUS * SUN_RADIUS) * 0.0005;
}

// The ground's colour (a dry grassland, albedo about 0.1), shared so the
// algorithms differ only in the sky. Lit by sunlight `sunT` (transmittance
// to the sun from the ground) and a little skylight.
const vec3 GROUND = vec3(0.1, 0.11, 0.075);

vec3 groundLight(vec3 normal, vec3 sun, vec3 sunT) {
    return GROUND / PI * SUN_IRRADIANCE * (sunT * max(dot(normal, sun), 0.0) + 0.06 * smoothstep(-0.1, 0.1, sun.y));
}

vec3 finish(vec3 col) {
    col *= exp2(exposure);
    col = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);
    return pow(col, vec3(1.0 / 2.2));
}
