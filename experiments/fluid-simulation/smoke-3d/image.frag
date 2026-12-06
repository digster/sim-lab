// The image: march each pixel's ray through the volume (a 2 × 2 × 2 box,
// one voxel = 1/32), adding up the light the smoke scatters towards the
// camera: at each sample, the light reaching it (from shadow.frag) plus a
// little skylight, times how much smoke there is, times how much of the
// ray is still unblocked. Hot smoke can also glow. Behind it, a floor that
// catches the smoke's shadow.

vec3 background(vec3 rd) {
    // Linear values: after the display curve, a dark blue-grey.
    return mix(vec3(0.006, 0.007, 0.01), vec3(0.025, 0.028, 0.038), clamp(rd.y * 0.5 + 0.5, 0.0, 1.0));
}

void main() {
    vec2 ndc = fragCoord / iResolution.xy * 2.0 - 1.0;
    vec4 far = inverseViewProjection * vec4(ndc, 1.0, 1.0);
    vec3 ro = cameraPosition;
    vec3 rd = normalize(far.xyz / far.w - ro);
    vec3 col = background(rd);

    // The floor, y = −1, out to a radius of 2.4: its shadow from the smoke.
    float tf = rd.y < 0.0 ? (-1.0 - ro.y) / rd.y : -1.0;
    vec3 floorColour = col;
    if (tf > 0.0) {
        vec3 f = ro + tf * rd;
        float r = length(f.xz);
        if (r < 2.4) {
            float lit = 1.0;
            vec3 pv = (f + 1.0) * 0.5 * float(N) + vec3(0.0, 0.5, 0.0);
            float sum = 0.0;
            for (int i = 1; i <= 40; i++) {
                vec3 q = pv + LIGHT * (2.0 * float(i));
                if (q.y > float(N)) break;
                if (all(greaterThan(q, vec3(0.0))) && all(lessThan(q, vec3(float(N))))) {
                    Slices s = slices(q);
                    sum += SAMPLE(smoke, s).r * 2.0;
                }
            }
            lit = exp(-0.35 * thickness * sum);
            vec3 ground = vec3(0.09, 0.085, 0.08) * (0.25 + 0.75 * lit * LIGHT.y);
            floorColour = mix(ground, col, smoothstep(1.6, 2.4, r));
        }
    }

    // The volume.
    vec3 inv = 1.0 / rd;
    vec3 t0 = (vec3(-1.0) - ro) * inv;
    vec3 t1 = (vec3(1.0) - ro) * inv;
    vec3 tmin = min(t0, t1);
    vec3 tmax = max(t0, t1);
    float tnear = max(max(tmin.x, tmin.y), max(tmin.z, 0.0));
    float tfar = min(min(tmax.x, tmax.y), tmax.z);

    vec3 light = vec3(0.0);
    float trans = 1.0;
    if (tnear < tfar) {
        float step = 1.5 * 2.0 / float(N);      // 1.5 voxels, in world units
        float dither = hash(vec3(fragCoord, float(iFrame % 64)));
        for (int i = 0; i < 160; i++) {
            float t = tnear + (float(i) + dither) * step;
            if (t > tfar || trans < 0.01) break;
            vec3 pv = (ro + t * rd + 1.0) * 0.5 * float(N);
            Slices s = slices(pv);
            vec2 sm = SAMPLE(smoke, s).rg;
            if (sm.r < 0.002 && sm.g < 0.01) continue;
            float lit = SAMPLE(shadow, s).r;
            float a = 1.0 - exp(-thickness * sm.r * 1.5);
            vec3 scatter = vec3(1.0, 0.97, 0.92) * 1.6 * lit + vec3(0.25, 0.3, 0.38);
            // Glow: hot smoke as a blackbody-ish ramp, dull red to yellow.
            vec3 hot = glow * sm.g * sm.g * vec3(3.0, 1.2, 0.35) * (0.3 + sm.g);
            light += trans * (a * scatter * 0.8 + hot * step * 8.0);
            trans *= 1.0 - a;
        }
    }
    vec3 c = light + trans * floorColour;
    c = c / (1.0 + c);            // gentle tone mapping
    fragColor = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
}
