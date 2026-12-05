// A cabochon: a stone polished into a smooth dome rather than faceted, for
// Opal and Cat's Eye and Star. Its effects happen just under the surface,
// so the dome only needs its surface: where a ray meets it, the normal, and
// directions bent into the stone.
//
// The dome is half an ellipsoid (radius 1, height 0.55) on a flat base at
// y = −0.3, in stone space (see toStone in gem.glsl).

const vec3 DOME = vec3(1.0, 0.55, 1.0);
const float BASE = -0.3;

// Where a ray (stone space) meets the dome from outside, and the outward
// normal there. False for a miss (or a hit on the flat base, which faces
// down and is never seen from above).
bool hitDome(Ray r, out float t, out vec3 n) {
    vec3 o = (r.origin - vec3(0.0, BASE, 0.0)) / DOME;
    vec3 d = r.dir / DOME;
    float a = dot(d, d);
    float b = dot(o, d);
    float c = dot(o, o) - 1.0;
    float disc = b * b - a * c;
    if (disc < 0.0) {
        return false;
    }
    t = (-b - sqrt(disc)) / a;
    vec3 p = r.origin + r.dir * t;
    if (t <= 0.0 || p.y < BASE) {
        return false;
    }
    n = normalize((p - vec3(0.0, BASE, 0.0)) / (DOME * DOME));
    return true;
}

// The direction light travels inside after entering through a surface with
// normal `n`, arriving along `travel` (index `eta` inside).
vec3 into(vec3 travel, vec3 n, float eta) {
    return refract(travel, n, 1.0 / eta);
}

// The brightness the light tent gives a point facing up, for the body
// colour of a translucent stone: roughly the tent's average.
const float TENT = 0.75;
