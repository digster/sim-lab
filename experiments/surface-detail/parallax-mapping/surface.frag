// Parallax mapping: shift the texture by the height under it.
//
// The view ray meets the flat plane at `uv`. Had the surface been as deep
// as the height field says, the ray would have gone on down and met it
// further along. Parallax mapping guesses how far, from the height at the
// point it already has (Kaneko et al., 2001):
//
//     uv' = uv − (v.xz / v.y) · (1 − h(uv)) · depth
//
// (v the direction to the eye, y up), then colours and lights the point at
// uv'. So deep parts slide away from the eye as you orbit, and the relief
// seems to have depth. One guess from one height: where the height changes
// quickly, or the view is grazing (v.y small, so the shift grows without
// limit), it smears. "Offset limiting" (Welsh, 2004) drops the division by
// v.y, so the shift can never exceed the depth: less depth, no smearing.

void main() {
    Ray ray = cameraRay(fragCoord);
    float t = topPlane(ray);
    if (t < 0.0) {
        fragColor = vec4(finish(besideTop(ray)), 1.0);
        return;
    }
    vec2 uv = (ray.origin + ray.dir * t).xz * SCALE;
    vec3 v = -ray.dir;
    float drop = (1.0 - heightAt(uv)) * depth * SCALE;
    vec2 shift = limit == 1 ? v.xz * drop : v.xz / max(v.y, 0.02) * drop;
    uv -= shift;
    fragColor = vec4(finish(shade(albedoAt(uv), heightNormal(uv), 1.0)), 1.0);
}
