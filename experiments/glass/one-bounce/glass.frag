// One-bounce refraction: how most real-time engines draw glass.
//
// Where the view ray meets the glass it bends once (Snell's law, GLSL's
// refract), and the scene behind is looked up along the bent ray straight
// away, as if the glass went on for ever: its back surface is never found,
// so the second bend, the path length and total internal reflection are
// all missing. Schlick's approximation mixes in the reflection. Two ways to
// look the scene up (`lookup`):
//
//   0  along the bent ray: what an environment map or a ray-traced
//      reflection probe gives in an engine;
//   1  screen-space offset: read the picture already drawn behind the glass
//      at a pixel shifted by how much the ray bent, as a "grab pass" or a
//      refraction texture does. Cheapest, and it can only show what is on
//      screen.
//
// Absorption uses a fixed `thickness`, because the true distance through
// the glass is never known. The scene is in ../shared/scene.glsl.

void main() {
    Ray ray = cameraRay(fragCoord);
    float t = traceGlass(ray);
    if (t < 0.0) {
        fragColor = vec4(finish(scene(ray)), 1.0);
        return;
    }
    vec3 p = ray.origin + ray.dir * t;
    vec3 n = glassNormal(p);

    // Schlick's Fresnel: F0 from the index, rising to 1 at grazing angles.
    float cosi = clamp(-dot(ray.dir, n), 0.0, 1.0);
    float f0 = pow((ior - 1.0) / (ior + 1.0), 2.0);
    float F = f0 + (1.0 - f0) * pow(1.0 - cosi, 5.0);
    vec3 reflected = scene(Ray(p + n * EPS, reflect(ray.dir, n)));

    vec3 bent = refract(ray.dir, n, 1.0 / ior);
    vec3 behind;
    if (lookup == 0) {
        behind = scene(Ray(p - n * EPS, bent));
    } else {
        // The bend seen from the camera: how far the bent ray turned, in
        // view space, scaled into pixels. The scene without the glass is
        // the picture drawn before it.
        vec2 turn = (view * vec4(bent - ray.dir, 0.0)).xy;
        behind = scene(cameraRay(fragCoord + turn * strength * iResolution.y));
    }
    behind *= absorption(thickness);

    vec3 col = mix(behind, reflected, F);
    if (show == 1) {
        col = behind * (1.0 - F);
    } else if (show == 2) {
        col = reflected * F;
    } else if (show == 3) {
        col = vec3(F);
    }
    fragColor = vec4(show == 3 ? col : finish(col), 1.0);
}
