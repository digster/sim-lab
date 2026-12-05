// Wrap lighting: the oldest real-time trick for soft, translucent things.
//
// An opaque diffuse surface is lit by max(n·l, 0): dark from the terminator
// on. Light that enters a translucent material comes out a little further
// round, so its shading "wraps" past the terminator. Wrap lighting fakes
// that by shifting the falloff:
//
//     wrapped = max((n·l + w) / (1 + w), 0)
//
// and tinting the extra band (wrapped − lambert) with the material's
// colour, as if it were light that scattered through. Everything else is
// an ordinary opaque, glossy surface: the jelly is still a painted solid.
// The scene and the wobble are in ../shared/.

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

    float ndl = dot(n, l);
    float lambert = max(ndl, 0.0);
    float wrapped = max((ndl + wrap) / (1.0 + wrap), 0.0);
    // The band past the terminator gets a deeper version of the colour:
    // light that scattered further has lost more of the other channels.
    vec3 scatter = albedo * albedo / max(max(albedo.r, max(albedo.g, albedo.b)), 1e-3);
    vec3 band = scatter * (wrapped - lambert);
    vec3 diffuse = (albedo * lambert + band) / PI * keyColor() + albedo * ambient(n);
    if (show == 1) {
        diffuse = albedo * lambert / PI * keyColor() + albedo * ambient(n);
    } else if (show == 2) {
        diffuse = band / PI * keyColor();
    }

    // A wet, glossy surface: a sharp highlight and the room reflected.
    float F = fresnel(clamp(dot(n, v), 0.0, 1.0), 1.0 / IOR);
    vec3 col = diffuse * (1.0 - F) + F * scene(Ray(p + n * EPS, reflect(ray.dir, n)));
    fragColor = vec4(finish(col), 1.0);
}
