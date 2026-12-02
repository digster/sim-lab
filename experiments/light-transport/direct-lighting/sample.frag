// Direct lighting only: the buffer pass. Each step adds one sample per
// pixel to `accum` (see ../shared/cornell.glsl for the scene and helpers,
// and ../shared/display.frag for the image).
//
// From the first matte surface the eye sees (after following mirror
// reflections), estimate the light arriving straight from the lamp with
// one random point on it:
//
//   L ≈ f · Le · cos θ · cos θ' / d² · A        (f = albedo / π)
//
// if a shadow ray shows that point is visible. That is one term of the
// rendering equation; everything lit by bounced light is missing. See
// README.md.

vec3 radiance(Ray ray, inout uint seed) {
    vec3 throughput = vec3(1.0);
    // Follow up to four mirror reflections to a matte surface or the light.
    for (int i = 0; i < 4; i++) {
        Hit hit = intersect(ray);
        if (hit.material == MAT_NONE) {
            return vec3(0.0);
        }
        if (hit.material == MAT_LIGHT) {
            // The light emits downwards only.
            return ray.dir.y > 0.0 ? throughput * lightRadiance() : vec3(0.0);
        }
        if (hit.material == MAT_MIRROR) {
            throughput *= hit.albedo;
            ray = Ray(hit.p + hit.n * EPS, reflect(ray.dir, hit.n));
            continue;
        }
        // A matte surface: one sample of the light.
        vec3 q = sampleLightPoint(seed);
        vec3 toLight = q - hit.p;
        float dist2 = dot(toLight, toLight);
        vec3 l = toLight / sqrt(dist2);
        float cosSurface = dot(hit.n, l);
        float cosLight = l.y; // the light faces down, (0, −1, 0)
        if (cosSurface <= 0.0 || cosLight <= 0.0 || !visible(hit.p + hit.n * EPS, q)) {
            return vec3(0.0);
        }
        float area = lightSize * lightSize;
        return throughput * hit.albedo / PI * lightRadiance() * cosSurface * cosLight * area / dist2;
    }
    return vec3(0.0);
}

void main() {
    uint seed = seedFor(fragCoord, iStep);
    // A random point in the pixel: anti-aliasing comes with the samples.
    vec2 jitter = vec2(random(seed), random(seed)) - 0.5;
    vec3 L = sane(radiance(cameraRay(fragCoord + jitter), seed));
    fragColor = texelFetch(accum, ivec2(fragCoord), 0) + vec4(L, 1.0);
}
