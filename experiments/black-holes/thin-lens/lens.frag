// Thin-lens deflection: each ray goes straight to its closest approach and
// is bent there, once, by Einstein's weak-field angle α = 4M/b (b its
// impact parameter, its closest distance to the hole had it gone straight).
// Rays aimed inside b = 3√3 are captured.
//
// This is how gravitational lensing by galaxies and stars is computed, and
// it is right far from the hole: the ring of distorted stars around it (an
// Einstein ring) is there. Close in, the bend is not small and does not
// happen at one point, so the disk's far side is lifted too little and the
// light that loops round the hole (the photon ring) is missing.

void main() {
    Ray ray = cameraRay(fragCoord);
    vec3 o = ray.origin;
    vec3 d = ray.dir;
    float L = -cross(o, d).y;
    // Closest approach of the straight line.
    float tc = -dot(o, d);
    vec3 closest = o + d * max(tc, 0.0);
    float b = length(closest);
    vec3 col;
    if (tc > 0.0 && b < CRITICAL) {
        // Captured, unless the disk is in front.
        float t = diskCrossing(o, closest);
        col = t >= 0.0 ? diskLight(mix(o, closest, t), L) : vec3(0.0);
        fragColor = vec4(finish(col), 1.0);
        return;
    }
    // Bend towards the hole by 4/b at the closest point.
    vec3 bent = d;
    if (tc > 0.0) {
        vec3 inward = -closest / b;
        float alpha = 4.0 / b;
        bent = normalize(d * cos(alpha) + inward * sin(alpha));
    }
    // The disk, along the first segment, then the second.
    vec3 far = closest + bent * 200.0;
    float t1 = diskCrossing(o, closest);
    float t2 = diskCrossing(closest, far);
    if (t1 >= 0.0) {
        col = diskLight(mix(o, closest, t1), L);
    } else if (t2 >= 0.0) {
        col = diskLight(mix(closest, far, t2), L);
    } else {
        col = stars(bent, length(fwidth(bent)));
    }
    fragColor = vec4(finish(col), 1.0);
}
