// Volumetric clouds: a layer of cloud from 1.5 to 4 km up, made of 3D
// noise, ray marched, and lit by the sun through the cloud itself.
//
// Clouds are water droplets: they scatter almost all light (very little is
// absorbed) and scatter it strongly forwards. Along each view ray through
// the layer, sample the density (fBm noise, thinned by `coverage`, shaped
// so bases are flat and tops rounded); at each sample, march a few steps
// towards the sun to find how much cloud the sunlight crossed:
// - Beer-Lambert: sunlight falls off as e^(−σ · depth);
// - the "powder" term (Schneider and Vos, 2015): just inside a cloud's sunlit
//   edge, light has not yet been scattered into the view direction, so
//   edges facing the sun are darker than Beer alone says: × (1 − e^(−2σ·depth));
// - a two-lobed Henyey-Greenstein phase function, strongly forward (the
//   silver lining when the sun is behind a cloud) with a little back;
// - light scattered many times inside the cloud, approximated (Wrenninge et
//   al., 2013) by adding fainter, less attenuated, less forward copies of
//   the single-scattered light: Σ 0.5ᵏ · e^(−0.5ᵏ · depth) · phase(0.5ᵏ g);
//   without it, thick cloud is far too dark inside;
// - ambient light from the sky, more at the cloud's top.
// Then the cloud is laid over the sky behind it (a short single-scattering
// march, as in Single Scattering), fading into haze with distance.

const float BASE = 1500.0;
const float TOP = 4000.0;

float hash13(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
}

float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = p - i;
    f = f * f * (3.0 - 2.0 * f);
    float a = mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x);
    float b = mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x);
    float c = mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x);
    float d = mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x);
    return mix(mix(a, b, f.y), mix(c, d, f.y), f.z);
}

// Cloud density at a point (metres; y up from the ground), `octaves` of
// detail.
float cloudDensity(vec3 p, int octaves) {
    float h = (p.y - BASE) / (TOP - BASE);
    if (h < 0.0 || h > 1.0) {
        return 0.0;
    }
    vec3 q = (p + vec3(iTime * wind, 0.0, iTime * wind * 0.3)) / 2200.0;
    float n = 0.0;
    float amp = 0.55;
    for (int i = 0; i < 5; i++) {
        if (i >= octaves) {
            break;
        }
        n += amp * noise3(q);
        q = q * 2.3 + vec3(1.7, 3.1, 0.9);
        amp *= 0.5;
    }
    // Flat bases, rounded tops.
    float shape = smoothstep(0.0, 0.12, h) * smoothstep(1.0, 0.4, h);
    // The noise averages about 0.53: cut it at a threshold that leaves
    // about `coverage` of the sky cloudy.
    return max(n * shape - mix(0.72, 0.36, coverage), 0.0) * density * 0.03;
}

// A quick sky: single scattering with few samples (see Single Scattering),
// steps growing along the ray (the air near the ground is densest).
vec3 skyRadiance(vec3 o, vec3 dir, vec3 sun) {
    float tGround = raySphere(o, dir, R_GROUND).x;
    float len = min(tGround > 0.0 ? tGround : raySphere(o, dir, R_TOP).y, 400e3);
    float mu = dot(dir, sun);
    const int STEPS = 16;
    vec3 depth = vec3(0.0);
    vec3 col = vec3(0.0);
    float previous = 0.0;
    for (int i = 0; i < STEPS; i++) {
        float t1 = len * pow((float(i) + 1.0) / float(STEPS), 2.0);
        float ds = t1 - previous;
        vec3 p = o + dir * (previous + 0.5 * ds);
        previous = t1;
        float h = length(p) - R_GROUND;
        depth += extinction(h, false) * ds;
        if (raySphere(p, sun, R_GROUND).x > 0.0) {
            continue;
        }
        float sl = raySphere(p, sun, R_TOP).y;
        vec3 sd = vec3(0.0);
        for (int j = 0; j < 4; j++) {
            sd += extinction(length(p + sun * (float(j) + 0.5) * sl / 4.0) - R_GROUND, false) * sl / 4.0;
        }
        col += exp(-(depth + sd)) * (rayleighScatter(h) * rayleighPhase(mu) + vec3(mieScatter(h) * miePhase(mu))) * ds;
    }
    return col * SUN_IRRADIANCE;
}

// Sunlight reaching height h (through the air, not the cloud).
vec3 sunlightAt(float h, vec3 sun) {
    vec3 p = vec3(0.0, R_GROUND + h, 0.0);
    if (raySphere(p, sun, R_GROUND).x > 0.0) {
        return vec3(0.0);
    }
    float sl = raySphere(p, sun, R_TOP).y;
    vec3 sd = vec3(0.0);
    for (int j = 0; j < 6; j++) {
        sd += extinction(length(p + sun * (float(j) + 0.5) * sl / 6.0) - R_GROUND, false) * sl / 6.0;
    }
    return exp(-sd) * SUN_IRRADIANCE;
}

float henyeyGreenstein(float mu, float g) {
    return (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
}

void main() {
    vec3 dir = viewDirection(fragCoord);
    vec3 sun = sunDirection();
    vec3 o = observer();
    vec3 sky = skyRadiance(o, dir, sun);
    float tGround = raySphere(o, dir, R_GROUND).x;
    if (tGround > 0.0) {
        vec3 g = o + dir * tGround;
        sky += groundLight(normalize(g), sun, sunlightAt(0.0, sun) / SUN_IRRADIANCE) * exp(-extinction(0.0, false) * tGround);
    }
    vec3 col = sky;
    float cloudT = 1.0;
    if (dir.y > 0.01) {
        // The layer, flat over the few tens of kilometres that matter.
        float t0 = BASE / dir.y;
        float t1 = min(TOP / dir.y, t0 + 25000.0);
        const int STEPS = 48;
        float ds = (t1 - t0) / float(STEPS);
        vec3 sunAtBase = sunlightAt(BASE, sun);
        vec3 sunAtTop = sunlightAt(TOP, sun);
        vec3 ambient = skyRadiance(o, vec3(0.0, 1.0, 0.0), sun) * 1.5;
        float mu = dot(dir, sun);
        vec3 light = vec3(0.0);
        float T = 1.0;
        // Jitter the start, so the steps do not show as layers.
        float t = t0 + ds * hash13(vec3(fragCoord, 0.0));
        for (int i = 0; i < STEPS; i++) {
            vec3 p = vec3(0.0, 2.0, 0.0) + dir * t;
            float sigma = cloudDensity(p, 5);
            if (sigma > 0.0) {
                // Sunlight through the cloud above this point.
                float depth = 0.0;
                for (int j = 0; j < 5; j++) {
                    depth += cloudDensity(p + sun * (float(j) + 0.5) * 220.0, 3) * 220.0;
                }
                float hf = (p.y - BASE) / (TOP - BASE);
                vec3 sunHere = mix(sunAtBase, sunAtTop, hf);
                // Single scattering plus two fainter octaves for the rest.
                float sunScatter = 0.0;
                float a = 1.0;
                for (int k = 0; k < 3; k++) {
                    float phase = mix(henyeyGreenstein(mu, 0.7 * a), henyeyGreenstein(mu, -0.25 * a), 0.3);
                    sunScatter += a * exp(-depth * a) * phase;
                    a *= 0.5;
                }
                float powder = 1.0 - exp(-2.0 * depth - 0.05);
                vec3 scattered = sunHere * sunScatter * powder * 2.0 + ambient * (0.3 + 0.7 * hf) * 0.25;
                float stepT = exp(-sigma * ds);
                light += T * scattered * (1.0 - stepT);
                T *= stepT;
                if (T < 0.01) {
                    break;
                }
            }
            t += ds;
        }
        // Distant clouds fade into the haze.
        float fade = exp(-t0 / 30000.0);
        col = mix(sky, sky * T + light, fade);
        cloudT = mix(1.0, T, fade);
    }
    // The sun, through the air and whatever cloud is in front of it.
    if (dir.y > 0.0) {
        col += sunDisk(dir, sunlightAt(2.0, sun) / SUN_IRRADIANCE) * cloudT;
    }
    fragColor = vec4(finish(col), 1.0);
}
