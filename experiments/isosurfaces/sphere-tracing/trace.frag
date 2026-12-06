// Sphere tracing (Hart, 1996): no mesh at all. Every pixel's ray steps
// forward by the field's value, which (nearly) says how far the nearest
// surface is, so each step is as long as it can safely be: big strides in
// empty space, tiny ones near the surface. The surface is drawn exactly,
// at the screen's resolution, whatever its shape.
//
// The field is in ../shared/field.glsl, the same as the meshers sample.

void main() {
    float when = animate == 1 ? iTime : 0.0;

    // The camera ray for this pixel.
    vec2 ndc = fragCoord / iResolution.xy * 2.0 - 1.0;
    vec4 far = inverseViewProjection * vec4(ndc, 1.0, 1.0);
    vec3 ro = cameraPosition;
    vec3 rd = normalize(far.xyz / far.w - ro);

    // Only march inside the grid's box: where the meshers look too.
    vec3 inv = 1.0 / rd;
    vec3 t0 = (vec3(-HALF) - ro) * inv;
    vec3 t1 = (vec3(HALF) - ro) * inv;
    vec3 tmin = min(t0, t1);
    vec3 tmax = max(t0, t1);
    float tnear = max(max(tmin.x, tmin.y), max(tmin.z, 0.0));
    float tfar = min(min(tmax.x, tmax.y), tmax.z);

    float t = tnear;
    int taken = 0;
    bool hit = false;
    if (tnear < tfar) {
        for (int i = 0; i < 512; i++) {
            if (i >= maxSteps) break;
            float d = fieldAt(ro + t * rd, shape, when);
            taken = i + 1;
            // Close enough: within a fraction of a pixel's width at this
            // distance.
            if (d < 0.0005 * t) {
                hit = true;
                break;
            }
            t += d * safety;
            if (t > tfar) break;
        }
    }

    if (show == 1) {
        // Steps taken: dark blue (few) to yellow (the limit); rays that
        // never enter the grid's box show the background.
        float s = float(taken) / float(maxSteps);
        vec3 c = mix(vec3(0.05, 0.08, 0.25), vec3(0.9, 0.2, 0.3), smoothstep(0.0, 0.5, s));
        c = mix(c, vec3(1.0, 0.9, 0.3), smoothstep(0.5, 1.0, s));
        fragColor = vec4(taken == 0 ? BACKGROUND : pow(c, vec3(1.0 / 2.2)), 1.0);
        return;
    }
    if (!hit) {
        fragColor = vec4(BACKGROUND, 1.0);
        return;
    }

    // The normal: the field's gradient (four samples on a tetrahedron).
    vec3 p = ro + t * rd;
    const vec2 e = vec2(1.0, -1.0) * 0.0005;
    vec3 n = normalize(
        e.xyy * fieldAt(p + e.xyy, shape, when) + e.yyx * fieldAt(p + e.yyx, shape, when) +
        e.yxy * fieldAt(p + e.yxy, shape, when) + e.xxx * fieldAt(p + e.xxx, shape, when));
    vec3 c = surfaceLight(n, -rd, BASE);
    fragColor = vec4(finish(c), 1.0);
}
