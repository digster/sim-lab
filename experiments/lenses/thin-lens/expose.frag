// The thin lens (Cook, Porter and Carpenter, 1984). A perfect lens with no
// thickness sends every ray from one point of the scene to one point of the
// film. So: find the point in focus that this pixel sees through the middle
// of the lens, pick a random point on the lens, and look from there towards
// it. Things at the focus distance look the same from all over the lens and
// come out sharp; nearer or further ones do not, and blur into the shape of
// the opening.

void main() {
    vec4 before = iStep == 0 ? vec4(0.0) : texelFetch(exposed, ivec2(fragCoord), 0);
    startDice(fragCoord, iStep);
    vec3 a = dice();
    // The pixel's place on the film (mm), jittered to soften edges.
    vec2 film = (fragCoord + a.xy - 0.5 - 0.5 * iResolution.xy) / iResolution.y * FILM;
    // The film sits where the focus distance is sharp: 1/f = 1/s + 1/v.
    float s = focus * 1000.0;
    float v = focal * s / max(s - focal, 1.0);
    vec3 centre = vec3(film, -v) / v; // depth 1
    vec3 sharp = centre * focus;
    // A point on the opening, f / N across.
    vec2 p = vec2(2.0);
    for (int i = 0; i < 12 && !insideIris(p, blades); i++) {
        p = dice().xy * 2.0 - 1.0;
    }
    vec3 from = vec3(p * 0.5 * focal / fNumber / 1000.0, 0.0);
    vec3 light = radiance(cameraPosition + toWorld(from), normalize(toWorld(sharp - from)));
    fragColor = before + vec4(light, 1.0);
}
