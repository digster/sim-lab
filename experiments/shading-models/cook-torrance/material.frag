// Cook-Torrance microfacet shading with GGX, as in Unreal, Unity, Filament
// and glTF's metallic-roughness materials.
//
//   f(l, v) = kd / π                       diffuse, what is not reflected
//           + D(h) · G(l, v) · F(v, h) / (4 (n·l)(n·v))     specular
//
// D: how many microfacets face h (GGX / Trowbridge-Reitz); G: how many are
// not hidden by others (Smith, height-correlated); F: how much a facet
// reflects at that angle (Schlick). Metals have no diffuse and tint F;
// dielectrics reflect about 4% head-on, untinted. The studio's light is
// added with the "split sum" approximation. See README.md.

// GGX normal distribution, α = roughness².
float distributionGGX(float ndh, float alpha) {
    float a2 = alpha * alpha;
    float d = ndh * ndh * (a2 - 1.0) + 1.0;
    return a2 / (PI * d * d);
}

// Smith's height-correlated masking-shadowing, folded together with the
// 1 / (4 (n·l)(n·v)) denominator (Heitz 2014; the form Filament uses).
float visibilitySmithGGX(float ndv, float ndl, float alpha) {
    float a2 = alpha * alpha;
    float gv = ndl * sqrt(ndv * ndv * (1.0 - a2) + a2);
    float gl = ndv * sqrt(ndl * ndl * (1.0 - a2) + a2);
    return 0.5 / max(gv + gl, 1e-5);
}

// The pre-integrated specular response to a uniform environment, as a
// scale and bias on F0 (Karis's analytic fit for mobile, 2014).
vec3 environmentBRDF(vec3 f0, float rough, float ndv) {
    const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022);
    const vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);
    vec4 r = rough * c0 + c1;
    float a004 = min(r.x * r.x, exp2(-9.28 * ndv)) * r.x + r.y;
    vec2 ab = vec2(-1.04, 1.04) * a004 + r.zw;
    return f0 * ab.x + ab.y;
}

vec3 shadeBall(vec3 p, vec3 n, vec3 v) {
    vec3 l = lightDirection();
    vec3 h = normalize(l + v);
    float ndl = max(dot(n, l), 0.0);
    float ndv = max(dot(n, v), 1e-4);
    float ndh = max(dot(n, h), 0.0);
    float vdh = max(dot(v, h), 0.0);
    float alpha = roughness * roughness;

    vec3 base = linear(baseColor);
    // Dielectrics reflect ~4% head-on; metals reflect their own colour.
    vec3 f0 = mix(vec3(0.04), base, metallic);
    vec3 kd = base * (1.0 - metallic);

    // Direct light.
    vec3 fresnel = fresnelSchlick(f0, vdh);
    vec3 specular = distributionGGX(ndh, alpha) * visibilitySmithGGX(ndv, ndl, alpha) * fresnel;
    vec3 diffuse = kd / PI * (1.0 - fresnel);
    vec3 directSpec = specular * lightColor() * ndl;
    vec3 directDiffuse = diffuse * lightColor() * ndl;

    // Studio light: the environment blurred by roughness, times the
    // pre-integrated BRDF (the split-sum approximation).
    vec3 r = reflect(-v, n);
    vec3 envSpec = environment(r, roughness) * environmentBRDF(f0, roughness, ndv);
    vec3 envDiffuse = kd * environmentDiffuse(n);

    switch (show) {
        case 1: return directSpec + directDiffuse;
        case 2: return envSpec + envDiffuse;
        case 3: return directSpec + envSpec;
        case 4: return directDiffuse + envDiffuse;
        case 5: return fresnelSchlick(f0, ndv);
        default: return directSpec + directDiffuse + envSpec + envDiffuse;
    }
}

void main() {
    Ray ray = cameraRay(fragCoord);
    Hit hit = traceScene(ray);
    vec3 col = hit.object == BALL ? shadeBall(hit.p, hit.n, -ray.dir) : shadeBackground(hit, ray);
    fragColor = vec4(finish(col), 1.0);
}
