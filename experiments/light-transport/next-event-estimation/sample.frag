// Path tracing with next-event estimation and multiple importance sampling:
// the buffer pass. Each step adds one path per pixel to `accum` (scene and
// helpers in ../shared/cornell.glsl, the image in ../shared/display.frag).
//
// The path bounces as in naive path tracing, but at every matte surface it
// also aims a shadow ray at a random point on the light ("next event").
// Now light can be found two ways: by that shadow ray, or by the bounce
// direction hitting the light. Counting both would count it twice, so each
// is weighted by the power heuristic (Veach 1995):
//
//   w_light = p_light² / (p_light² + p_bsdf²),   w_bsdf = p_bsdf² / (…)
//
// whichever technique was more likely to find that direction gets most of
// the weight: shadow rays for small lights, bounces for big ones. Light
// reached through a mirror can only be found by bouncing, so it keeps its
// full weight. See README.md.

vec3 radiance(Ray ray, inout uint seed) {
    bool mis = sampling == 0;
    vec3 sum = vec3(0.0);
    vec3 throughput = vec3(1.0);
    int matte = 0;
    // How the current ray was chosen: by the eye or a mirror (the light
    // could not have been aimed at), or by a matte bounce with density
    // `bouncePdf` from point `from`.
    bool aimable = false;
    float bouncePdf = 0.0;
    vec3 from = vec3(0.0);
    for (int i = 0; i < 64; i++) {
        Hit hit = intersect(ray);
        if (hit.material == MAT_NONE) {
            break;
        }
        if (hit.material == MAT_LIGHT) {
            if (ray.dir.y > 0.0) {
                float w = 1.0;
                if (aimable) {
                    float lp = lightPdf(from, hit.p);
                    w = mis ? bouncePdf * bouncePdf / (bouncePdf * bouncePdf + lp * lp) : 0.0;
                }
                sum += throughput * lightRadiance() * w;
            }
            break;
        }
        if (hit.material == MAT_MIRROR) {
            throughput *= hit.albedo;
            ray = Ray(hit.p + hit.n * EPS, reflect(ray.dir, hit.n));
            aimable = false;
            continue;
        }
        matte++;
        if (matte > bounces) {
            break;
        }
        vec3 brdf = hit.albedo / PI;

        // Next event: a shadow ray to a random point on the light.
        vec3 q = sampleLightPoint(seed);
        vec3 toLight = q - hit.p;
        vec3 l = normalize(toLight);
        float cosSurface = dot(hit.n, l);
        if (cosSurface > 0.0 && l.y > 0.0 && visible(hit.p + hit.n * EPS, q)) {
            float lp = lightPdf(hit.p, q);
            float bp = cosSurface / PI;
            float w = mis ? lp * lp / (lp * lp + bp * bp) : 1.0;
            sum += throughput * brdf * lightRadiance() * cosSurface / lp * w;
        }

        // Bounce on, cosine-distributed.
        vec3 dir = sampleCosine(hit.n, seed);
        bouncePdf = max(dot(hit.n, dir), 0.0) / PI;
        from = hit.p;
        aimable = true;
        throughput *= hit.albedo;
        ray = Ray(hit.p + hit.n * EPS, dir);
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
