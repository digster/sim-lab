// Random walk: the buffer pass. Each step follows one random path per pixel
// through the jelly and adds what it brings back to `accum` (the image is
// ../shared/display.frag; scene and wobble in ../shared/).
//
// This is the reference the other three approximate: a volumetric path
// tracer. A path refracts in (or reflects, with Fresnel's probability),
// then walks: it flies a random distance (exponentially distributed: the
// chance of meeting a particle per unit length is σt), scatters into a new
// direction drawn from the Henyey-Greenstein phase function, and repeats,
// until it reaches the surface and refracts out (or reflects back in) and
// looks up the scene. At every scattering point it also asks the key light
// directly (next-event estimation), which is how almost all the light
// arrives: through the jelly, along the straight line to the light.
//
// Colour: red, green and blue thin out at different rates (σt differs), so
// each path picks one channel to sample its flight distances by, and is
// weighted by how likely those distances were for all three (the balance
// heuristic, "spectral MIS"). That keeps one path useful for every colour.

const int MAX_EVENTS = 256;

vec3 sampleHG(vec3 dir, float g, inout uint seed) {
    float u = random(seed);
    float cosTheta;
    if (abs(g) < 1e-3) {
        cosTheta = 1.0 - 2.0 * u;
    } else {
        float s = (1.0 - g * g) / (1.0 - g + 2.0 * g * u);
        cosTheta = (1.0 + g * g - s * s) / (2.0 * g);
    }
    float sinTheta = sqrt(max(1.0 - cosTheta * cosTheta, 0.0));
    float phi = 2.0 * PI * random(seed);
    return frameAround(dir) * vec3(sinTheta * cos(phi), sinTheta * sin(phi), cosTheta);
}

float mean3(vec3 v) {
    return (v.x + v.y + v.z) / 3.0;
}

vec3 radiance(Ray ray, inout uint seed) {
    float t = traceJelly(ray);
    if (t < 0.0) {
        return scene(ray);
    }
    vec3 p = ray.origin + ray.dir * t;
    vec3 n = jellyNormal(p);
    float F = fresnel(clamp(-dot(ray.dir, n), 0.0, 1.0), 1.0 / IOR);
    if (random(seed) < F) {
        return scene(Ray(p + n * EPS, reflect(ray.dir, n)));
    }

    vec3 sigmaS3 = sigmaS();
    vec3 sigmaT = sigmaA() + sigmaS3;
    vec3 l = keyDirection();
    vec3 through = vec3(1.0);
    vec3 sum = vec3(0.0);
    vec3 dir = refract(ray.dir, n, 1.0 / IOR);
    vec3 pos = p - n * EPS;
    bool scattered = false;
    for (int event = 0; event < MAX_EVENTS; event++) {
        // Flight distance, sampled with one channel's σt.
        float pick = random(seed) * 3.0;
        float channelSigma = pick < 1.0 ? sigmaT.r : (pick < 2.0 ? sigmaT.g : sigmaT.b);
        float s = channelSigma > 1e-5 ? -log(1.0 - random(seed)) / channelSigma : 1e9;
        // A flight shorter than the distance to the nearest surface (what the
        // distance field says here) cannot reach it, so the costly trace to
        // the surface is needed only for longer ones: in cloudy jelly, most
        // flights are short.
        float toSurface = s < -jellySDF(pos) ? 1e9 : traceInside(pos, dir);
        if (s < toSurface) {
            // A scattering event. Weight: σs · T(s) over the average pdf.
            vec3 T = exp(-sigmaT * s);
            through *= sigmaS3 * T / max(mean3(sigmaT * T), 1e-12);
            pos += dir * s;
            // Next-event estimation: the key light, straight through the
            // jelly to the surface (its bending there is ignored).
            vec3 toLight = exp(-sigmaT * traceInside(pos, l));
            // (0.97: about the 3% the surface reflects away from light
            // coming in from the key.)
            sum += through * phaseHG(dot(dir, l), anisotropy) * keyColor() * toLight * 0.97;
            dir = sampleHG(dir, anisotropy, seed);
            scattered = true;
            // Russian roulette keeps long walks affordable without bias.
            if (event > 8) {
                float keep = clamp(max(through.r, max(through.g, through.b)), 0.05, 0.95);
                if (random(seed) > keep) {
                    break;
                }
                through /= keep;
            }
            continue;
        }
        // Reached the surface. Weight: T(d) over the average chance of
        // flying that far.
        vec3 T = exp(-sigmaT * toSurface);
        through *= T / max(mean3(T), 1e-12);
        vec3 q = pos + dir * toSurface;
        vec3 outward = jellyNormal(q);
        float Fo = fresnel(clamp(dot(dir, outward), 0.0, 1.0), IOR);
        if (random(seed) < Fo) {
            dir = reflect(dir, outward);
            pos = q - outward * EPS;
            continue;
        }
        // Out: the scene beyond. Once the key light has been counted at a
        // scattering point, leave its disc out here, or it would count twice.
        Ray leaving = Ray(q + outward * EPS, refract(dir, -outward, IOR));
        sum += through * sceneWith(leaving, !scattered);
        break;
    }
    return sum;
}

void main() {
    uint seed = seedFor(fragCoord, iStep);
    vec2 jitter = vec2(random(seed), random(seed)) - 0.5;
    vec3 L = radiance(cameraRay(fragCoord + jitter), seed);
    if (any(isnan(L)) || any(isinf(L))) {
        L = vec3(0.0);
    }
    L = min(L, vec3(20.0));
    // While the jelly wobbles an average over time would smear it, so each
    // pixel starts over with every sample until the spring has settled.
    vec4 spring = texelFetch(wobble, ivec2(0, 0), 0);
    bool moving = length(spring.xy) > 2e-3 || length(spring.zw) > 2e-2;
    vec4 previous = texelFetch(accum, ivec2(fragCoord), 0);
    fragColor = moving ? vec4(L, 1.0) : previous + vec4(L, 1.0);
}
