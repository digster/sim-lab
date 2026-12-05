// Parallax occlusion mapping: march the view ray down through the height
// field, still on the flat polygon (Tatarchuk, 2006).
//
// From where the view ray meets the top plane, step along it in `layers`
// equal steps of depth, moving across the pattern as the ray would, and
// stop at the first step that is below the surface. The exact crossing is
// then found by linear interpolation between that step and the one before.
// Now bumps hide what is behind them (occlusion), and the relief holds up
// at fairly low angles. From the point found, a second march towards the
// sun tells whether a bump is in the way: self-shadowing, softened by how
// far the ray dips below the surface.
//
// It still draws on the flat polygon: at the slab's edge the relief ends in
// a straight line (no silhouette), and too few layers show as steps.

// From the plane point `uv` along the ray's pattern-space direction `dir`
// (pattern units per unit of depth fraction), the point where the ray meets
// the surface, and the depth fraction there.
vec2 march(vec2 uv, vec2 dir, out float hitDepth) {
    float layer = 1.0 / float(layers);
    float current = 0.0;
    float below = 1.0 - heightAt(uv);
    vec2 at = uv;
    for (int i = 0; i < 256; i++) {
        if (i >= layers || current >= below) {
            break;
        }
        at += dir * layer;
        current += layer;
        below = 1.0 - heightAt(at);
    }
    // Interpolate between this step (below the surface by `after`) and the
    // one before (above it by `before`).
    vec2 prev = at - dir * layer;
    float after = current - below;
    float before = (1.0 - heightAt(prev)) - (current - layer);
    float w = after / max(after + before, 1e-5);
    hitDepth = current - w * layer;
    return mix(at, prev, w);
}

// How much sun reaches the surface point `uv` at depth fraction `d`: march
// up towards the sun and keep the deepest the ray goes under the surface.
float selfShadow(vec2 uv, float d) {
    vec3 l = sunDirection();
    vec2 dir = l.xz / max(l.y, 0.05) * depth * SCALE;
    float steps = float(layers) * 0.5;
    float shadow = 1.0;
    for (int i = 1; i < 128; i++) {
        float s = float(i) / steps;
        if (s > d || float(i) > steps) {
            break;
        }
        float rayDepth = d - s;
        float surfaceDepth = 1.0 - heightAt(uv + dir * s);
        shadow = min(shadow, 1.0 - clamp((rayDepth - surfaceDepth) * 8.0, 0.0, 1.0));
    }
    return shadow;
}

void main() {
    Ray ray = cameraRay(fragCoord);
    float t = topPlane(ray);
    if (t < 0.0) {
        fragColor = vec4(finish(besideTop(ray)), 1.0);
        return;
    }
    vec2 uv = (ray.origin + ray.dir * t).xz * SCALE;
    vec3 v = -ray.dir;
    vec2 dir = -v.xz / max(v.y, 0.02) * depth * SCALE;
    float d;
    vec2 hit = march(uv, dir, d);
    float shadow = shadows == 1 ? selfShadow(hit, d) : 1.0;
    if (show == 1) {
        fragColor = vec4(vec3(shadow), 1.0);
        return;
    }
    fragColor = vec4(finish(shade(albedoAt(hit), heightNormal(hit), shadow)), 1.0);
}
