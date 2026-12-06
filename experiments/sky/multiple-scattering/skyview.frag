// Hillaire's sky, table 3 of 3: the sky as seen from the observer, every
// frame (it changes with the sun). For each direction of the table, march
// the view ray (30 steps) and add, at each step, sunlight scattered once
// towards the camera (sun transmittance from table 1, Rayleigh and Mie
// phase functions) and the multiply-scattered light from table 2 (Ψ times
// the scattering coefficient), each dimmed on its way to the camera.
// Ozone is included in the extinction.

void main() {
    vec2 uv = fragCoord / iResolution.xy;
    float azimuth = uv.x * PI;
    float elevation = vToElevation(uv.y);
    vec3 sun = sunDirection();
    // Directions relative to the sun's azimuth.
    float sunAz = atan(sun.x, -sun.z);
    float az = sunAz + azimuth;
    vec3 dir = vec3(sin(az) * cos(elevation), sin(elevation), -cos(az) * cos(elevation));
    vec3 o = observer();
    float tGround = raySphere(o, dir, R_GROUND).x;
    float len = tGround > 0.0 ? tGround : raySphere(o, dir, R_TOP).y;
    // Long rays at the horizon: cap them, the rest is too dim to matter.
    len = min(len, 400e3);
    float mu = dot(dir, sun);
    float pR = rayleighPhase(mu);
    float pM = miePhase(mu);
    const int STEPS = 30;
    vec3 throughput = vec3(1.0);
    vec3 col = vec3(0.0);
    // Steps grow along the ray (more near the camera, where the air is
    // densest): t_i = len · (i / STEPS)².
    float previous = 0.0;
    for (int i = 0; i < STEPS; i++) {
        float t1 = len * pow((float(i) + 1.0) / float(STEPS), 2.0);
        float ds = t1 - previous;
        vec3 x = o + dir * (previous + 0.5 * ds);
        previous = t1;
        float h = length(x) - R_GROUND;
        vec3 sR = rayleighScatter(h);
        float sM = mieScatter(h);
        vec3 ext = extinction(h, true);
        vec3 stepT = exp(-ext * ds);
        vec3 integral = (1.0 - stepT) / max(ext, vec3(1e-12));
        vec3 sunT = transmittanceToSpace(x, sun);
        vec3 single = sunT * (sR * pR + vec3(sM * pM));
        vec3 multiple = multipleScattering(x, sun) * (sR + vec3(sM));
        col += throughput * (single + multiple) * integral;
        throughput *= stepT;
    }
    fragColor = vec4(col * SUN_IRRADIANCE, 1.0);
}
