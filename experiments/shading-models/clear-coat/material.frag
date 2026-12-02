// Clear coat: a two-layer material, as in Filament and Autodesk Standard
// Surface. A thin transparent coat (a dielectric with F0 = 0.04) sits on a
// GGX base. Light the coat reflects never reaches the base, so the base is
// scaled by (1 − Fc):
//
//   f = base · (1 − Fc) + coat specular
//
// The coat has its own (usually tiny) roughness, so a car shows a sharp
// mirror of the studio over a soft, coloured sheen. Optional metallic
// flakes: tiny tilted mirrors in the base that glint. The scene is in
// ../shared/scene.glsl. See README.md.

float distributionGGX(float ndh, float alpha) {
    float a2 = alpha * alpha;
    float d = ndh * ndh * (a2 - 1.0) + 1.0;
    return a2 / (PI * d * d);
}

float visibilitySmithGGX(float ndv, float ndl, float alpha) {
    float a2 = alpha * alpha;
    float gv = ndl * sqrt(ndv * ndv * (1.0 - a2) + a2);
    float gl = ndv * sqrt(ndl * ndl * (1.0 - a2) + a2);
    return 0.5 / max(gv + gl, 1e-5);
}

// The coat's visibility term: Kelemen's cheap approximation, fine for a
// smooth layer.
float visibilityKelemen(float ldh) {
    return 0.25 / max(ldh * ldh, 1e-4);
}

vec3 environmentBRDF(vec3 f0, float rough, float ndv) {
    const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022);
    const vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);
    vec4 r = rough * c0 + c1;
    float a004 = min(r.x * r.x, exp2(-9.28 * ndv)) * r.x + r.y;
    vec2 ab = vec2(-1.04, 1.04) * a004 + r.zw;
    return f0 * ab.x + ab.y;
}

vec3 hash3(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
}

vec3 shadeBall(vec3 p, vec3 n, vec3 v) {
    vec3 l = lightDirection();
    vec3 h = normalize(l + v);
    float ndl = max(dot(n, l), 0.0);
    float ndv = max(dot(n, v), 1e-4);
    float vdh = max(dot(v, h), 0.0);

    // Flakes: each small cell of the surface tilts the base's normal a
    // little at random, so some cells catch the light and sparkle.
    vec3 cell = floor(p * 90.0);
    vec3 jitter = hash3(cell) * 2.0 - 1.0;
    vec3 nBase = normalize(n + jitter * 0.35 * flakes);

    // The base: GGX with its own colour, metalness and roughness.
    vec3 base = linear(baseColor);
    vec3 f0 = mix(vec3(0.04), base, metallic);
    float alpha = roughness * roughness;
    vec3 fBase = fresnelSchlick(f0, vdh);
    float ndhBase = max(dot(nBase, h), 0.0);
    float ndlBase = max(dot(nBase, l), 0.0);
    vec3 baseSpec = distributionGGX(ndhBase, alpha) * visibilitySmithGGX(ndv, ndlBase, alpha) * fBase;
    // Flakes are mirror-like: a sharp extra lobe weighted by how many there are.
    float flakeAlpha = 0.02;
    baseSpec += flakes * 0.06 * distributionGGX(ndhBase, flakeAlpha) * visibilitySmithGGX(ndv, ndlBase, flakeAlpha) * fBase;
    vec3 baseDiffuse = base * (1.0 - metallic) / PI * (1.0 - fBase);
    vec3 baseDirect = (baseDiffuse + baseSpec) * lightColor() * ndlBase;
    vec3 baseEnv = base * (1.0 - metallic) * environmentDiffuse(n)
        + environment(reflect(-v, n), roughness) * environmentBRDF(f0, roughness, ndv);

    // The coat: a smooth dielectric layer on top.
    float coatAlpha = max(coatRoughness * coatRoughness, 0.0004);
    float fc = (0.04 + 0.96 * pow(1.0 - vdh, 5.0)) * coat;
    float coatSpec = distributionGGX(max(dot(n, h), 0.0), coatAlpha) * visibilityKelemen(max(dot(l, h), 0.0)) * fc;
    vec3 coatDirect = vec3(coatSpec) * lightColor() * ndl;
    float fcView = (0.04 + 0.96 * pow(1.0 - ndv, 5.0)) * coat;
    vec3 coatEnv = environment(reflect(-v, n), coatRoughness) * fcView;

    // What the coat reflects does not reach the base (and back out).
    return (baseDirect + baseEnv) * (1.0 - fcView) + coatDirect + coatEnv;
}

void main() {
    Ray ray = cameraRay(fragCoord);
    Hit hit = traceScene(ray);
    vec3 col = hit.object == BALL ? shadeBall(hit.p, hit.n, -ray.dir) : shadeBackground(hit, ray);
    fragColor = vec4(finish(col), 1.0);
}
