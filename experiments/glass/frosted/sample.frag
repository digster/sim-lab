// Frosted glass: the buffer pass. Each step traces one random path per
// pixel through a rough glass surface and adds it to `accum` (the image is
// ../shared/display.frag, the scene ../shared/scene.glsl).
//
// A frosted (sand-blasted, acid-etched) surface is smooth glass at a scale
// too small to see, tilted every which way. Walter et al.'s microfacet
// model for rough transmission treats it as tiny facets whose normals m
// follow a GGX distribution of width α = roughness². At each surface a path
// picks one facet normal at random (importance-sampling GGX), then
// reflects off it with the probability Fresnel gives, or refracts through
// it otherwise. The facets that a path cannot see, or that its new
// direction would pass through, are accounted for by the Smith masking
// weight. Averaging many such paths gives the blurred, glowing look of
// frosted glass; at roughness 0 it is ray-traced glass, sampled at random.

// A GGX-distributed facet normal around `n` (Walter et al., eqs. 35–36).
vec3 sampleFacet(vec3 n, float alpha, inout uint seed) {
    float u = random(seed);
    float phi = 2.0 * PI * random(seed);
    float tanTheta2 = alpha * alpha * u / max(1.0 - u, 1e-6);
    float cosTheta = inversesqrt(1.0 + tanTheta2);
    float sinTheta = sqrt(max(1.0 - cosTheta * cosTheta, 0.0));
    vec3 a = abs(n.x) > 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 tx = normalize(cross(a, n));
    vec3 ty = cross(n, tx);
    return normalize(tx * (sinTheta * cos(phi)) + ty * (sinTheta * sin(phi)) + n * cosTheta);
}

// Smith's masking for GGX: the share of facets facing `m` that direction
// `v` sees past the others (0 for a facet seen from behind).
float smithG1(vec3 v, vec3 m, vec3 n, float alpha) {
    float vn = dot(v, n);
    if (dot(v, m) * vn <= 0.0) {
        return 0.0;
    }
    float tan2 = max(1.0 - vn * vn, 0.0) / max(vn * vn, 1e-8);
    return 2.0 / (1.0 + sqrt(1.0 + alpha * alpha * tan2));
}

vec3 radiance(Ray ray, inout uint seed) {
    float alpha = max(roughness * roughness, 1e-4);
    vec3 through = vec3(1.0);
    vec3 pos = ray.origin;
    vec3 dir = ray.dir;
    bool inside = false;
    for (int i = 0; i < bounces; i++) {
        float t;
        if (inside) {
            t = traceInside(pos, dir);
            through *= absorption(t);
        } else {
            t = traceGlass(Ray(pos, dir));
            if (t < 0.0) {
                return through * scene(Ray(pos, dir));
            }
        }
        vec3 q = pos + dir * t;
        vec3 outward = glassNormal(q);
        // The macro normal on the side the path arrives from, and the
        // index ratio across the boundary in its direction of travel.
        vec3 n = inside ? -outward : outward;
        float eta = inside ? ior : 1.0 / ior;
        vec3 m = sampleFacet(n, alpha, seed);
        vec3 wi = -dir;
        float cosi = dot(wi, m);
        if (cosi <= 0.0) {
            break; // a facet facing away: the path is lost
        }
        float F = fresnel(cosi, eta);
        vec3 next;
        if (random(seed) < F) {
            next = reflect(dir, m);
            if (dot(next, n) <= 0.0) {
                break; // reflected into the surface
            }
        } else {
            next = refract(dir, m, eta);
            if (dot(next, n) >= 0.0) {
                break; // "refracted" back out the way it came
            }
            inside = !inside;
        }
        // Choosing reflection or refraction with probability F cancels
        // Fresnel; sampling facets by D leaves the masking weight (Walter
        // et al., eq. 41).
        through *= cosi * smithG1(wi, m, n, alpha) * smithG1(next, m, n, alpha)
            / max(abs(dot(wi, n)) * abs(dot(m, n)), 1e-6);
        dir = next;
        pos = q + (dot(dir, outward) > 0.0 ? outward : -outward) * EPS;
    }
    // Still bouncing after `bounces` surfaces: dropped.
    return vec3(0.0);
}

void main() {
    uint seed = seedFor(fragCoord, iStep);
    vec2 jitter = vec2(random(seed), random(seed)) - 0.5;
    vec3 L = radiance(cameraRay(fragCoord + jitter), seed);
    if (any(isnan(L)) || any(isinf(L))) {
        L = vec3(0.0);
    }
    // Rare paths that find the small, very bright key light make sparkling
    // "fireflies" for thousands of samples; clamping them trades a little
    // energy for a clean picture sooner.
    fragColor = texelFetch(accum, ivec2(fragCoord), 0) + vec4(min(L, vec3(8.0)), 1.0);
}
