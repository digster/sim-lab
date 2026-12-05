// Thickness-based translucency: the backlight trick from Frostbite
// (Barré-Brisebois and Bouchard, GDC 2011), used for skin, leaves, wax and
// ice in many games.
//
// Light from behind a thin object shines through it towards the viewer,
// dimmed by how much material it crossed. The trick adds, to an ordinary
// opaque shading, a term that is bright when you look towards the light
// through the object:
//
//     h  = normalize(l + n · distortion)          the light, bent a little by the surface
//     LT = scale · max(v · −h, 0)^power · e^(−σ · thickness)
//
// `thickness` is the distance through the jelly towards the light. Games
// precompute it per vertex (an "inverted ambient occlusion" map); here it is
// traced (`traceInside` towards the light). There is still no real
// scattering: the glow is a lobe around the light's direction, not light
// spreading through the volume. Scene and wobble in ../shared/.

void main() {
    Ray ray = cameraRay(fragCoord);
    float t = traceJelly(ray);
    if (t < 0.0) {
        fragColor = vec4(finish(scene(ray)), 1.0);
        return;
    }
    vec3 p = ray.origin + ray.dir * t;
    vec3 n = jellyNormal(p);
    vec3 v = -ray.dir;
    vec3 l = keyDirection();
    vec3 albedo = jellyColor();

    // Ordinary opaque shading, as without the trick.
    vec3 surface = albedo * max(dot(n, l), 0.0) / PI * keyColor() + albedo * ambient(n);

    // The translucency term.
    float thickness = traceInside(p - n * EPS, l);
    vec3 h = normalize(l + n * distortion);
    float lobe = pow(clamp(dot(v, -h), 0.0, 1.0), power) * scale;
    // Scattering also removes light from the straight path; count half of
    // it, as if half were scattered on towards the eye.
    vec3 extinction = sigmaA() + 0.5 * sigmaS();
    vec3 through = exp(-extinction * thickness);
    // A little light arrives from every side, not just from the key.
    vec3 glow = albedo * (lobe * keyColor() + 0.3 * ambient(-n)) * through;

    vec3 col = surface + glow;
    if (show == 1) {
        col = glow;
    } else if (show == 2) {
        fragColor = vec4(vec3(clamp(thickness / 2.0, 0.0, 1.0)), 1.0);
        return;
    }
    float F = fresnel(clamp(dot(n, v), 0.0, 1.0), 1.0 / IOR);
    col = col * (1.0 - F) + F * scene(Ray(p + n * EPS, reflect(ray.dir, n)));
    fragColor = vec4(finish(col), 1.0);
}
