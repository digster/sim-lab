// Velvet: a sheen model for fuzzy cloth.
//
// Velvet and velour are covered in short fibres standing up from the
// weave. Looked at head on you see down between them, into the dark,
// coloured pile; at a grazing angle you see the fibres' sides, which catch
// the light: velvet is darker where it faces you and glows at its edges,
// the opposite of a plastic or a metal. A microfacet "sheen" lobe models
// this (Estevez and Kulla's "Charlie" sheen, 2017): treat the fibres' sides
// as facets whose normals are nearly perpendicular to the surface, with a
// distribution peaked at grazing half vectors,
//
//     D(h) = (2 + 1/α) · sin(θh)^(1/α) / (2π)
//
// and Neubelt and Pettineo's visibility term V = 1 / (4 (n·l + n·v − (n·l)(n·v))).
// Under it, a diffuse layer for the pile's colour. The scene is in
// ../shared/fabric.glsl.

const float FLOOR = -0.48;

float charlieD(float roughness, float NoH) {
    float invAlpha = 1.0 / roughness;
    float sin2h = max(1.0 - NoH * NoH, 0.0078125);
    return (2.0 + invAlpha) * pow(sin2h, invAlpha * 0.5) / (2.0 * PI);
}

float neubeltV(float NoV, float NoL) {
    return clamp(1.0 / (4.0 * (NoL + NoV - NoL * NoV)), 0.0, 1.0);
}

void main() {
    Ray r = cameraRay(fragCoord);
    float t = traceCushion(r);
    if (t < 0.0) {
        fragColor = vec4(finish(room(r, FLOOR)), 1.0);
        return;
    }
    vec3 p = r.origin + r.dir * t;
    vec3 n = cushionNormal(p);
    vec3 v = -r.dir;
    vec3 albedo = pow(color, vec3(2.2));
    // The sheen is the fibres' own colour, lighter than the pile.
    vec3 sheenColor = mix(albedo, sqrt(albedo), 0.6) * sheen;
    float NoV = clamp(dot(n, v), 1e-3, 1.0);
    vec3 diffuse = albedo * ambient(n);
    vec3 glow = sheenColor * ambient(n) * 2.0 * pow(1.0 - NoV, 3.0);
    for (int i = 0; i < 2; i++) {
        vec3 l = i == 0 ? keyDirection() : rimDirection();
        vec3 lc = i == 0 ? keyColor() : rimColor();
        float NoL = max(dot(n, l), 0.0);
        if (NoL <= 0.0) {
            continue;
        }
        float shadow = i == 0 ? cushionShadow(p + n * 0.01, l) : 1.0;
        vec3 h = normalize(l + v);
        float NoH = clamp(dot(n, h), 0.0, 1.0);
        diffuse += albedo / PI * NoL * lc * shadow;
        glow += sheenColor * charlieD(roughness, NoH) * neubeltV(NoV, NoL) * NoL * lc * shadow;
    }
    vec3 col = diffuse + glow;
    if (show == 1) {
        col = diffuse;
    } else if (show == 2) {
        col = glow;
    }
    fragColor = vec4(finish(col), 1.0);
}
