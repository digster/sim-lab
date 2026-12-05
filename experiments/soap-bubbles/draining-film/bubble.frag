// Draining film: the image pass. The bubble is drawn as in Static Film,
// but the thickness at each point comes from the simulated film (the
// buffer `film`, see film.frag), read at the point's latitude and
// longitude. A new bubble swells to full size in half a second; a popped
// one is gone until the next is blown (the buffer `life`, see life.frag).

// Thickness in nanometres at a point of the unit sphere.
float thickness(vec3 n) {
    vec2 uv = vec2(atan(n.z, n.x) / (2.0 * PI) + 0.5, asin(clamp(n.y, -1.0, 1.0)) / PI + 0.5);
    return textureLod(film, uv, 0.0).x * 1000.0;
}

void main() {
    vec4 state = texelFetch(life, ivec2(0, 0), 0);
    Ray ray = cameraRay(fragCoord);
    float radius = smoothstep(0.0, 0.5, state.x);
    vec2 t = state.y >= 0.0 ? vec2(-1.0) : sphereHits(ray, vec3(0.0), max(radius, 1e-3));
    if (t.x < 0.0) {
        fragColor = vec4(finish(environment(ray.dir)), 1.0);
        return;
    }
    vec3 n1 = normalize(ray.origin + ray.dir * t.x);
    vec3 n2 = normalize(ray.origin + ray.dir * t.y);
    float d1 = thickness(n1);
    float d2 = thickness(n2);
    if (show == 1) {
        fragColor = vec4(vec3(clamp(d1 / 1000.0, 0.0, 1.0)), 1.0);
        return;
    }
    vec3 R1 = soapFilm(d1, -dot(ray.dir, n1));
    vec3 R2 = soapFilm(d2, dot(ray.dir, n2));
    vec3 front = R1 * environment(reflect(ray.dir, n1));
    vec3 back = (1.0 - R1) * R2 * (1.0 - R1) * environment(reflect(ray.dir, -n2));
    vec3 through = (1.0 - R1) * (1.0 - R2) * environment(ray.dir);
    fragColor = vec4(finish(front + back + through), 1.0);
}
