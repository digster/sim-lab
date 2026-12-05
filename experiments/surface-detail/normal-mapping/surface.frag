// Normal mapping: light the flat polygon as if it were bumpy.
//
// The slab's top is drawn as the flat plane it is, but at each point the
// lighting uses the normal of the height field there (its slope, from
// central differences: heightNormal in ../shared/surface.glsl), as a game
// reads it from a normal map. Bumps facing the sun brighten, those facing
// away darken, so the eye reads relief. Nothing moves: every point is drawn
// where the flat plane is, so the bricks do not shift against each other
// as you orbit, nothing hides anything, and nothing casts a shadow.

void main() {
    Ray ray = cameraRay(fragCoord);
    float t = topPlane(ray);
    if (t < 0.0) {
        fragColor = vec4(finish(besideTop(ray)), 1.0);
        return;
    }
    vec2 uv = (ray.origin + ray.dir * t).xz * SCALE;
    vec3 n = heightNormal(uv);
    if (show == 1) {
        n = vec3(0.0, 1.0, 0.0);
    } else if (show == 2) {
        // The normal map itself, as games store it: xyz in 0..1 (z up here).
        fragColor = vec4(n.xzy * 0.5 + 0.5, 1.0);
        return;
    }
    fragColor = vec4(finish(shade(albedoAt(uv), n, 1.0)), 1.0);
}
