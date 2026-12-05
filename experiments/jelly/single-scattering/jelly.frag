// Single scattering: the jelly as a volume of tiny particles in a clear
// gel, ray-marched.
//
// The view ray refracts into the jelly and is marched across it. Each step
// asks: how much key light reaches this point (dimmed along the straight
// path from the surface towards the light), how much of it the particles
// here turn towards the eye (the scattering coefficient σs times the
// Henyey-Greenstein phase function), and how much of that survives the way
// back out (dimmed along the view ray). With extinction σt = σa + σs, the
// radiance reaching the eye is the sum
//
//     L = Σ  T(eye→x) · σs · p(θ) · E_key · T(x→light) · Δs
//         + T(eye→exit) · L_behind
//
// where T(d) = e^(−σt d). That is the "single scattering" approximation:
// light scattered once is counted, light that scatters again is lost. It is
// right for clear jelly with a little haze and too dark for milky jelly,
// where most light scatters many times (compare with Random Walk). The
// scene and wobble are in ../shared/.

void main() {
    Ray ray = cameraRay(fragCoord);
    float t = traceJelly(ray);
    if (t < 0.0) {
        fragColor = vec4(finish(scene(ray)), 1.0);
        return;
    }
    vec3 p = ray.origin + ray.dir * t;
    vec3 n = jellyNormal(p);
    vec3 l = keyDirection();

    float F = fresnel(clamp(-dot(ray.dir, n), 0.0, 1.0), 1.0 / IOR);
    vec3 reflected = F * scene(Ray(p + n * EPS, reflect(ray.dir, n)));

    // Across the jelly along the refracted ray.
    vec3 dir = refract(ray.dir, n, 1.0 / IOR);
    vec3 start = p - n * EPS;
    float across = traceInside(start, dir);
    vec3 sigmaT = sigmaA() + sigmaS();
    float ds = across / float(marchSteps);
    float phase = phaseHG(dot(dir, l), anisotropy);
    vec3 scattered = vec3(0.0);
    vec3 transmittance = vec3(1.0);
    for (int i = 0; i < marchSteps; i++) {
        vec3 x = start + dir * (float(i) + 0.5) * ds;
        // Key light at x: through the jelly from the surface towards it.
        vec3 toLight = exp(-sigmaT * traceInside(x, l));
        // Plus the room's light, about the same from every side (so the
        // phase function integrates to 1), dimmed as if by a third of a
        // unit of jelly: a guess, since it is not traced.
        vec3 room = ambient(vec3(0.0, 1.0, 0.0)) / PI * exp(-sigmaT * 0.3);
        vec3 inscatter = sigmaS() * (phase * keyColor() * toLight + room);
        // Exact integral over the step for a constant source.
        vec3 stepT = exp(-sigmaT * ds);
        scattered += transmittance * inscatter * (1.0 - stepT) / max(sigmaT, vec3(1e-4));
        transmittance *= stepT;
    }

    // What lies behind, seen through the jelly: refracted out at the far
    // side (one exit only; light totally reflected there is dropped).
    vec3 q = start + dir * across;
    vec3 outward = jellyNormal(q);
    float Fo = fresnel(clamp(dot(dir, outward), 0.0, 1.0), IOR);
    vec3 behind = vec3(0.0);
    if (Fo < 1.0) {
        behind = (1.0 - Fo) * scene(Ray(q + outward * EPS, refract(dir, -outward, IOR)));
    }

    vec3 col = reflected + (1.0 - F) * (scattered + transmittance * behind);
    if (show == 1) {
        col = (1.0 - F) * scattered;
    } else if (show == 2) {
        col = (1.0 - F) * transmittance * behind;
    }
    fragColor = vec4(finish(col), 1.0);
}
