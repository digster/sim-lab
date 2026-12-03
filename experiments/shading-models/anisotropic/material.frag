// Anisotropic GGX: a metal whose microfacets are stretched along a
// direction, like brushed aluminium or a spun pot base.
//
// GGX with two roughnesses, αt along the tangent t and αb along the
// bitangent b (Burley 2012; Kulla & Conty 2017 for the parametrisation):
//
//   D(h) = 1 / (π αt αb · ((t·h/αt)² + (b·h/αb)² + (n·h)²)²)
//
// and a matching Smith visibility term. A highlight stretches across the
// grooves (where facets are rough) and stays sharp along them. The studio's
// reflection is bent towards the grain, as Filament does. The scene is in
// ../shared/scene.glsl. See README.md.

float distributionAniso(float tdh, float bdh, float ndh, float at, float ab) {
    float d = (tdh * tdh) / (at * at) + (bdh * bdh) / (ab * ab) + ndh * ndh;
    return 1.0 / (PI * at * ab * d * d);
}

float visibilityAniso(float at, float ab, float tdv, float bdv, float tdl, float bdl, float ndv, float ndl) {
    float lambdaV = ndl * length(vec3(at * tdv, ab * bdv, ndv));
    float lambdaL = ndv * length(vec3(at * tdl, ab * bdl, ndl));
    return 0.5 / max(lambdaV + lambdaL, 1e-5);
}

// Karis's analytic environment BRDF (see the Cook-Torrance algorithm).
vec3 environmentBRDF(vec3 f0, float rough, float ndv) {
    const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022);
    const vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);
    vec4 r = rough * c0 + c1;
    float a004 = min(r.x * r.x, exp2(-9.28 * ndv)) * r.x + r.y;
    vec2 ab = vec2(-1.04, 1.04) * a004 + r.zw;
    return f0 * ab.x + ab.y;
}

// A cheap hash for the brush marks.
float hash(float x) {
    return fract(sin(x * 127.1) * 43758.5453);
}

vec3 shadeBall(vec3 p, vec3 n, vec3 v) {
    // The grain: circles around the vertical axis, or meridians through
    // the poles. (Near the poles the circles shrink; t is undefined there.)
    vec3 around = normalize(cross(vec3(0.0, 1.0, 0.0), n) + vec3(1e-4, 0.0, 0.0));
    vec3 meridian = normalize(cross(n, around));
    vec3 t = grain == 0 ? around : meridian;
    vec3 b = normalize(cross(n, t));

    // Brush marks: thin bands across the grain with slightly different
    // roughness, so the streaks break up as on real brushed metal.
    float across = grain == 0 ? asin(clamp(n.y, -1.0, 1.0)) : atan(n.z, n.x);
    float band = hash(floor(across * 140.0)) * 0.6 + hash(floor(across * 31.0)) * 0.4;
    float rough = clamp(roughness * (1.0 + marks * 0.45 * (band - 0.5)), 0.02, 1.0);

    float alpha = rough * rough;
    float at = max(alpha * (1.0 + anisotropy), 0.001);
    float ab = max(alpha * (1.0 - anisotropy), 0.001);

    vec3 l = lightDirection();
    vec3 h = normalize(l + v);
    float ndl = max(dot(n, l), 0.0);
    float ndv = max(dot(n, v), 1e-4);
    vec3 f0 = linear(baseColor);
    vec3 fresnel = fresnelSchlick(f0, max(dot(v, h), 0.0));
    float d = distributionAniso(dot(t, h), dot(b, h), max(dot(n, h), 0.0), at, ab);
    float vis = visibilityAniso(at, ab, dot(t, v), dot(b, v), dot(t, l), dot(b, l), ndv, ndl);
    vec3 direct = d * vis * fresnel * lightColor() * ndl;

    // The studio: reflect around a normal bent towards the plane across the
    // grain, which stretches reflections the way the highlight stretches.
    vec3 grainTangent = cross(b, v);
    vec3 grainNormal = normalize(cross(grainTangent, b));
    vec3 bent = normalize(mix(n, grainNormal, abs(anisotropy) * clamp(rough * 2.0, 0.0, 1.0)));
    vec3 env = environment(reflect(-v, bent), rough) * environmentBRDF(f0, rough, ndv);
    return direct + env;
}

void main() {
    Ray ray = cameraRay(fragCoord);
    Hit hit = traceScene(ray);
    vec3 col = hit.object == BALL ? shadeBall(hit.p, hit.n, -ray.dir) : shadeBackground(hit, ray);
    fragColor = vec4(finish(col), 1.0);
}
