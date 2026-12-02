// Naive path tracing: the buffer pass. Each step adds one path per pixel
// to `accum` (scene and helpers in ../shared/cornell.glsl, the image in
// ../shared/display.frag).
//
// The rendering equation says the light leaving a point is what it emits
// plus the light arriving from every direction, weighted by the surface's
// BRDF. A path tracer estimates that integral with one random direction at
// each bounce, recursively: from the eye, bounce in a random direction
// (cosine-distributed for a matte surface, so that the BRDF × cos / pdf
// weight is just the albedo), and count the light's emission only when a
// path happens to hit it. Unbiased and complete, but noisy. See README.md.

vec3 radiance(Ray ray, inout uint seed) {
    vec3 sum = vec3(0.0);
    vec3 throughput = vec3(1.0);
    int matte = 0; // matte bounces so far
    for (int i = 0; i < 64; i++) {
        Hit hit = intersect(ray);
        if (hit.material == MAT_NONE) {
            break;
        }
        if (hit.material == MAT_LIGHT) {
            if (ray.dir.y > 0.0) {
                sum += throughput * lightRadiance();
            }
            break;
        }
        if (hit.material == MAT_MIRROR) {
            throughput *= hit.albedo;
            ray = Ray(hit.p + hit.n * EPS, reflect(ray.dir, hit.n));
            continue;
        }
        matte++;
        if (matte > bounces) {
            break;
        }
        // Bounce in a cosine-distributed direction: f · cos / pdf = albedo.
        throughput *= hit.albedo;
        ray = Ray(hit.p + hit.n * EPS, sampleCosine(hit.n, seed));
        // Russian roulette: after three bounces, end dim paths at random
        // and boost the survivors, which keeps the estimate unbiased.
        if (matte >= 3) {
            float keep = min(max(throughput.r, max(throughput.g, throughput.b)), 0.95);
            if (random(seed) > keep) {
                break;
            }
            throughput /= keep;
        }
    }
    return sum;
}

void main() {
    uint seed = seedFor(fragCoord, iStep);
    vec2 jitter = vec2(random(seed), random(seed)) - 0.5;
    vec3 L = sane(radiance(cameraRay(fragCoord + jitter), seed));
    fragColor = texelFetch(accum, ivec2(fragCoord), 0) + vec4(L, 1.0);
}
