// Blinn-Phong (Blinn, 1977): the shading model of fixed-function OpenGL
// and Direct3D, and of most games until the mid-2000s.
//
//   colour = ambient · kd                       (constant fill light)
//          + kd · max(n·l, 0) · light            (Lambert diffuse)
//          + ks · (n·h)^shininess · light        (the highlight)
//
// h is the half vector between the light and view directions: the
// highlight is brightest where the surface normal points halfway between
// them, as a mirror would need. The scene (ball, floor, light, studio) is
// in ../shared/scene.glsl; this file only decides how the ball reflects.
// See README.md.

vec3 shadeBall(vec3 p, vec3 n, vec3 v) {
    vec3 l = lightDirection();
    vec3 h = normalize(l + v);
    vec3 kd = linear(albedo);
    float ndl = max(dot(n, l), 0.0);
    // The bare model's highlight grows dimmer as it grows sharper, so a
    // shinier material looks darker overall. Normalising by
    // (s + 8) / (8π) keeps the reflected energy roughly constant.
    float norm = normalized != 0 ? (shininess + 8.0) / (8.0 * PI) : 1.0;
    float highlight = norm * pow(max(dot(n, h), 0.0), shininess);
    vec3 diffuse = kd / PI * lightColor() * ndl;
    // The highlight is gated by n·l, so it never shows on the unlit side.
    vec3 spec = specular * highlight * lightColor() * ndl;
    // Ambient: in the original model a constant; here the studio's average
    // light from the direction the surface faces.
    vec3 fill = ambient * kd * environmentDiffuse(n);
    return fill + diffuse + spec;
}

void main() {
    Ray ray = cameraRay(fragCoord);
    Hit hit = traceScene(ray);
    vec3 col = hit.object == BALL ? shadeBall(hit.p, hit.n, -ray.dir) : shadeBackground(hit, ray);
    fragColor = vec4(finish(col), 1.0);
}
