// Single scattering (Nishita et al., 1993): march along the view ray
// through the atmosphere; at each step, sunlight arrives (dimmed by the air
// between the sun and that point), a little of it scatters towards the
// camera, and that is dimmed again on its way to the camera.
//
//   L = Σ  T(camera ↔ p) · [σR(p) PR(θ) + σM(p) PM(θ)] · T(p ↔ sun) · E_sun · Δs
//
// T is transmittance, e^(−optical depth), the optical depth being the
// integral of the extinction coefficient along the path (here a second,
// shorter march towards the sun from every sample). Air molecules
// (Rayleigh) and aerosols (Mie) scatter; light that scatters twice or more
// is left out, and so is ozone (as in Nishita's paper). Points whose path
// to the sun is blocked by the Earth get no sunlight: Earth's shadow.

const int VIEW_SAMPLES = 32;
const int SUN_SAMPLES = 8;

// Optical depth from `p` towards the sun to the top of the atmosphere, or
// −1 if the Earth is in the way.
vec3 depthToSun(vec3 p, vec3 sun) {
    if (raySphere(p, sun, R_GROUND).x > 0.0) {
        return vec3(-1.0);
    }
    float len = raySphere(p, sun, R_TOP).y;
    float ds = len / float(SUN_SAMPLES);
    vec3 depth = vec3(0.0);
    for (int i = 0; i < SUN_SAMPLES; i++) {
        float h = length(p + sun * (float(i) + 0.5) * ds) - R_GROUND;
        depth += extinction(h, false) * ds;
    }
    return depth;
}

void main() {
    vec3 dir = viewDirection(fragCoord);
    vec3 sun = sunDirection();
    vec3 o = observer();
    // March to the top of the atmosphere, or to the ground.
    float tGround = raySphere(o, dir, R_GROUND).x;
    float len = tGround > 0.0 ? tGround : raySphere(o, dir, R_TOP).y;
    float mu = dot(dir, sun);
    float pR = rayleighPhase(mu);
    float pM = miePhase(mu);
    float ds = len / float(VIEW_SAMPLES);
    vec3 depth = vec3(0.0);
    vec3 col = vec3(0.0);
    for (int i = 0; i < VIEW_SAMPLES; i++) {
        vec3 p = o + dir * (float(i) + 0.5) * ds;
        float h = length(p) - R_GROUND;
        vec3 e = extinction(h, false);
        depth += e * ds * 0.5;
        vec3 sunDepth = depthToSun(p, sun);
        if (sunDepth.x >= 0.0) {
            vec3 t = exp(-(depth + sunDepth));
            col += t * (rayleighScatter(h) * pR + vec3(mieScatter(h) * pM)) * ds;
        }
        depth += e * ds * 0.5;
    }
    col *= SUN_IRRADIANCE;
    vec3 viewT = exp(-depth);
    if (tGround > 0.0) {
        // The ground: lit by the sun through the air (and a little skylight).
        vec3 p = o + dir * tGround;
        vec3 sunDepth = depthToSun(p + normalize(p) * 1.0, sun);
        vec3 sunT = sunDepth.x >= 0.0 ? exp(-sunDepth) : vec3(0.0);
        col += viewT * groundLight(normalize(p), sun, sunT);
    } else {
        vec3 sunDepth = depthToSun(o, sun);
        col += sunDisk(dir, sunDepth.x >= 0.0 ? viewT : vec3(0.0));
    }
    fragColor = vec4(finish(col), 1.0);
}
