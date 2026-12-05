// Static film: a soap bubble whose film has a fixed shape. Gravity drains
// a bubble's water downwards, so its film is thinnest at the top and
// thickens towards the bottom; slow swirls stir it. The thickness is a
// formula of height, plus animated noise:
//
//     d(y) = top + (bottom − top) · ((1 − y) / 2)^profile,   y from −1 to 1
//
// A ray meets the film twice, at the front and at the back. Each reflects
// the studio, coloured by thin-film interference at its own thickness
// (soapFilm in ../shared/film.glsl); what passes both shows the studio
// behind, almost unchanged, since the film is far too thin to bend light.

float thickness(vec3 n) {
    float h = pow(0.5 - 0.5 * n.y, profile);
    float d = mix(topThickness, bottomThickness, h);
    float s = noise(n * 3.0 + vec3(0.0, iTime * 0.15, 0.0)) + 0.5 * noise(n * 7.0 - vec3(iTime * 0.1));
    return d * (1.0 + swirl * (s - 0.75) * 0.8);
}

void main() {
    Ray ray = cameraRay(fragCoord);
    vec2 t = sphereHits(ray, vec3(0.0), 1.0);
    if (t.x < 0.0) {
        fragColor = vec4(finish(environment(ray.dir)), 1.0);
        return;
    }
    vec3 n1 = normalize(ray.origin + ray.dir * t.x);
    vec3 n2 = normalize(ray.origin + ray.dir * t.y);
    float d1 = thickness(n1);
    float d2 = thickness(n2);
    if (show == 1) {
        // Thickness as grey: black at 0, white at 1000 nm.
        fragColor = vec4(vec3(clamp(d1 / 1000.0, 0.0, 1.0)), 1.0);
        return;
    }
    vec3 R1 = soapFilm(d1, -dot(ray.dir, n1));
    vec3 R2 = soapFilm(d2, dot(ray.dir, n2));
    // The front film reflects; the back film reflects from inside, back out
    // through the front; the rest passes through both.
    vec3 front = R1 * environment(reflect(ray.dir, n1));
    vec3 back = (1.0 - R1) * R2 * (1.0 - R1) * environment(reflect(ray.dir, -n2));
    vec3 through = (1.0 - R1) * (1.0 - R2) * environment(ray.dir);
    vec3 col = front + back + through;
    if (show == 2) {
        col = front;
    }
    fragColor = vec4(finish(col), 1.0);
}
