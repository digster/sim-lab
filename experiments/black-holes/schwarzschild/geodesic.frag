// Schwarzschild geodesics: each ray is traced along the exact path light
// takes around a non-spinning black hole.
//
// Light near a mass M moves in a plane, and its orbit u(φ) = 1/r obeys
//   d²u/dφ² + u = 3M u²,
// the Newtonian straight line (u'' + u = 0) plus a term from general
// relativity. The same paths come from integrating, in ordinary 3D space,
//   d²x/dλ² = −(3/2) h² x / r⁵,     h = |x × dx/dλ| (conserved),
// a fictitious force that is easy to step through (the trick used by
// renderers such as Riccardo Antonelli's Starless). Each pixel steps its
// ray (velocity Verlet, steps shorter near the hole) until it falls inside
// the horizon, escapes far away, or crosses the disk, checking each step
// for a crossing of the disk's plane. A ray may cross the plane several
// times: the first crossing inside the disk is what it sees.
//
// What appears: the disk's far side lifted over the hole (light from behind
// bent over the top and under the bottom), a thin bright ring just outside
// the shadow (light that looped round the hole before escaping), a shadow
// 2.6 times the horizon's radius, and the stars bent into rings.

const int STEPS = 400;

void main() {
    Ray ray = cameraRay(fragCoord);
    vec3 x = ray.origin;
    vec3 v = ray.dir;
    float L = -cross(x, v).y;
    float h2 = dot(cross(x, v), cross(x, v));
    vec3 col = vec3(0.0);
    bool done = false;
    bool captured = false;
    vec3 dir = v;
    for (int i = 0; i < STEPS; i++) {
        float r = length(x);
        // Steps shorter near the hole, longer far away.
        float dt = clamp(0.05 * r * r / 6.0, 0.02, 1.0) * stepScale;
        vec3 a = -1.5 * h2 * x / pow(r, 5.0);
        vec3 next = x + v * dt + 0.5 * a * dt * dt;
        float rn = length(next);
        vec3 an = -1.5 * h2 * next / pow(rn, 5.0);
        v += 0.5 * (a + an) * dt;
        float t = diskCrossing(x, next);
        if (t >= 0.0) {
            col = diskLight(mix(x, next, t), L);
            done = true;
            break;
        }
        x = next;
        if (rn < HORIZON * 1.01) {
            captured = true;
            break;
        }
        if (rn > 120.0 && dot(x, v) > 0.0) {
            break;
        }
    }
    dir = normalize(v);
    // Stars are looked up outside the loop, so fwidth sees every pixel.
    vec3 sky = stars(dir, length(fwidth(dir)));
    if (!done && !captured) {
        col = sky;
    }
    fragColor = vec4(finish(col), 1.0);
}
