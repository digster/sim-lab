// Ray-traced glass: follow the light through the object.
//
// At every surface Fresnel's equations (exact, unpolarised; `fresnel` in
// ../shared/scene.glsl) split the light into a reflected and a transmitted
// part. Inside, the path is traced to the back surface, where the light
// either leaves, bent the other way, or, past the critical angle, is totally
// reflected and travels on inside. Along the way the glass absorbs by the
// distance travelled (Beer-Lambert, `absorption`).
//
// GLSL has no recursion, so this follows one path: the light that goes in,
// and every internal reflection after that, adding each branch that leaves
// the glass weighted by what is left of the light (`through`). The front
// reflection is one more branch. Light still inside after `bounces`
// internal bounces is dropped (Show: Light trapped inside shows how much).

void main() {
    Ray ray = cameraRay(fragCoord);
    float t = traceGlass(ray);
    if (t < 0.0) {
        fragColor = vec4(finish(scene(ray)), 1.0);
        return;
    }
    vec3 p = ray.origin + ray.dir * t;
    vec3 n = glassNormal(p);

    // The front surface: reflect F, let 1 − F in.
    float F = fresnel(clamp(-dot(ray.dir, n), 0.0, 1.0), 1.0 / ior);
    vec3 front = F * scene(Ray(p + n * EPS, reflect(ray.dir, n)));
    vec3 through = vec3(1.0 - F);
    vec3 dir = refract(ray.dir, n, 1.0 / ior);
    vec3 pos = p - n * EPS;

    vec3 behind = vec3(0.0);
    for (int i = 0; i < bounces; i++) {
        float d = traceInside(pos, dir);
        vec3 q = pos + dir * d;
        through *= absorption(d);
        vec3 outward = glassNormal(q);
        // Leaving: from glass (n = ior) into air, with the normal on the
        // ray's side being −outward.
        float Fi = fresnel(clamp(dot(dir, outward), 0.0, 1.0), ior);
        if (Fi < 1.0) {
            vec3 leaving = refract(dir, -outward, ior);
            behind += through * (1.0 - Fi) * scene(Ray(q + outward * EPS, leaving));
        }
        // The rest reflects back inside (all of it beyond the critical angle).
        through *= Fi;
        dir = reflect(dir, outward);
        pos = q - outward * EPS;
    }

    vec3 col = front + behind;
    if (show == 1) {
        col = front;
    } else if (show == 2) {
        col = behind;
    } else if (show == 3) {
        // What never got out, on a log scale (white: all of it; each step
        // of grey down: half as much; black: 1/4096 or less). Bright where
        // total internal reflection keeps the light bouncing inside.
        float trapped = max(dot(through, vec3(1.0 / 3.0)), 1e-9);
        fragColor = vec4(vec3(clamp(1.0 + log2(trapped) / 12.0, 0.0, 1.0)), 1.0);
        return;
    }
    fragColor = vec4(finish(col), 1.0);
}
