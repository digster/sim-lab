// A real lens: every ray goes from the film out through each glass surface
// in turn, bending by Snell's law at its own colour's index. Nothing here
// knows about blur, vignetting, distortion or colour fringes; they are what
// the glasses do.

void main() {
    vec4 before = iStep == 0 ? vec4(0.0) : texelFetch(exposed, ivec2(fragCoord), 0);
    startDice(fragCoord, iStep);
    vec3 a = dice();
    Ideal p = idealLens(lens, focus * 1000.0);
    float widest = 0.5 * WIDTH[START[lens] + IRIS[lens]];
    float iris = min(widest, p.focal / (2.0 * fNumber * p.entranceSize));

    // Upside down on the film, as in a camera.
    vec2 film = -(fragCoord + a.xy - 0.5 - 0.5 * iResolution.xy) / iResolution.y * FILM;
    vec3 o = vec3(film, p.depth + p.film + shift);
    // Aim at the iris as it looks from the film, a little oversized, since
    // off the axis it looks shifted; what misses is stopped on the way.
    float r = 1.35 * iris * abs(p.leavingSize);
    vec2 q = dice().xy;
    vec2 disc = sqrt(q.x) * vec2(cos(2.0 * PI * q.y), sin(2.0 * PI * q.y)) * r;
    vec3 to = vec3(disc, p.depth + p.leaving) - o;
    // A virtual pupil can lie behind the film; the light still leaves towards the glass.
    vec3 d = normalize(to) * (to.z > 0.0 ? -1.0 : 1.0);

    // One colour per ray, each three times as bright.
    int c = int(min(a.z * 3.0, 2.0));
    vec3 one = c == 0 ? vec3(3.0, 0.0, 0.0) : c == 1 ? vec3(0.0, 3.0, 0.0) : vec3(0.0, 0.0, 3.0);
    float wave = c == 0 ? 0.61 : c == 1 ? 0.55 : 0.465;

    vec3 light = vec3(0.0);
    if (outThrough(lens, iris, blades, wave, p.depth, o, d)) {
        // Fewer rays per area reach the film at a slant (cos⁴), and only
        // (1/1.35)² of those aimed are inside the iris even on the axis.
        float cosine = abs(normalize(to).z);
        float weight = 1.35 * 1.35 * cosine * cosine * cosine * cosine;
        vec3 from = cameraPosition + toWorld(vec3(o.xy, o.z - p.entrance) / 1000.0);
        light = one * weight * radiance(from, normalize(toWorld(d)));
    }
    fragColor = before + vec4(light, 1.0);
}
