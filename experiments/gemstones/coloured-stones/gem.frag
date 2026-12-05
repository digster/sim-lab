// Coloured stones: faceted tracing (traceStone in ../shared/facets.glsl)
// with absorption, one path per pixel in RGB.
//
// A ruby is red because chromium in it absorbs green and blue; how red
// depends on how far the light travels inside. By Beer-Lambert each colour
// channel keeps e^(−σ d) of the light over a distance d, with
// σ = −ln(tint) · density: the tint is what one unit of the stone lets
// through. Facets that send light round the stone for longer show deep
// colour; where light finds a short way out the stone looks pale or
// "windowed". Dispersion is left out: in coloured stones it is weak and the
// body colour hides it. The studio and turntable are in ../shared/gem.glsl.

void main() {
    buildCut();
    Ray world = cameraRay(fragCoord);
    Ray r = toStone(world);
    float t;
    vec3 n;
    if (!enterStone(r, t, n)) {
        fragColor = vec4(finish(studio(world.dir)), 1.0);
        return;
    }
    vec3 sigma = -log(max(pow(tint, vec3(2.2)), vec3(1e-3))) * density;
    float leaked;
    vec3 col = traceStone(r, t, n, ior, sigma, bounces, leaked);
    if (show == 1) {
        // The distance light entering here travels before leaving, along
        // the main path: grey per unit (white: 4 units or more).
        vec3 p = r.origin + r.dir * t;
        vec3 dir = refract(r.dir, n, 1.0 / ior);
        vec3 pos = p - n * EPS;
        float total = 0.0;
        for (int i = 0; i < 16; i++) {
            if (i >= bounces) {
                break;
            }
            vec3 outward;
            float d = exitStone(pos, dir, outward);
            total += d;
            if (fresnel(clamp(dot(dir, outward), 0.0, 1.0), ior) < 1.0) {
                break;
            }
            vec3 q = pos + dir * d;
            dir = reflect(dir, outward);
            pos = q - outward * EPS;
        }
        fragColor = vec4(vec3(clamp(total / 4.0, 0.0, 1.0)), 1.0);
        return;
    }
    fragColor = vec4(finish(col), 1.0);
}
