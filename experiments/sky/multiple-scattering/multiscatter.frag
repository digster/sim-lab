// Hillaire's sky, table 2 of 3: light scattered two or more times.
//
// Hillaire's insight: after a couple of bounces, light in the atmosphere
// is spread almost evenly in direction, so the higher orders can be found
// from the second alone. From a point, look in 64 directions (an even grid
// over the sphere), and add up along each:
//   L₂ — sunlight scattered once along the way (with an even, isotropic
//        phase), plus sunlight reflected by the ground where the direction
//        meets it: the light arriving after two scatterings;
//   f  — the fraction of light, arriving evenly from all directions, that
//        the same path would scatter back to the point.
// If one bounce sends back a fraction f, all of them together send back
// 1 + f + f² + … = 1/(1 − f) of the first, so Ψ = L₂ / (1 − f). Computed
// once (and again when the haze or the ground's albedo changes).

void main() {
    if (iStep > 0) {
        fragColor = texelFetch(multiscatter, ivec2(fragCoord), 0);
        return;
    }
    vec2 uv = fragCoord / iResolution.xy;
    float muS = uv.x * 2.0 - 1.0;
    float h = uv.y * ATMOSPHERE;
    vec3 p = vec3(0.0, R_GROUND + max(h, 1.0), 0.0);
    vec3 sun = vec3(sqrt(max(1.0 - muS * muS, 0.0)), muS, 0.0);
    const float ISOTROPIC = 1.0 / (4.0 * PI);
    const int N = 8;
    const int STEPS = 20;
    vec3 L2 = vec3(0.0);
    vec3 f = vec3(0.0);
    for (int a = 0; a < N; a++) {
        for (int b = 0; b < N; b++) {
            // An even grid over the sphere (equal-area in cos θ).
            float cosT = 1.0 - 2.0 * (float(a) + 0.5) / float(N);
            float phi = 2.0 * PI * (float(b) + 0.5) / float(N);
            float sinT = sqrt(1.0 - cosT * cosT);
            vec3 dir = vec3(sinT * cos(phi), cosT, sinT * sin(phi));
            float tGround = raySphere(p, dir, R_GROUND).x;
            float len = tGround > 0.0 ? tGround : raySphere(p, dir, R_TOP).y;
            float ds = len / float(STEPS);
            vec3 throughput = vec3(1.0);
            vec3 lum = vec3(0.0);
            vec3 frac = vec3(0.0);
            for (int i = 0; i < STEPS; i++) {
                vec3 x = p + dir * (float(i) + 0.5) * ds;
                float hx = length(x) - R_GROUND;
                vec3 scatter = rayleighScatter(hx) + vec3(mieScatter(hx));
                vec3 ext = extinction(hx, true);
                vec3 stepT = exp(-ext * ds);
                // Integrate the step analytically: ∫ e^(−ext t) dt = (1 − T)/ext.
                vec3 integral = (1.0 - stepT) / max(ext, vec3(1e-12));
                vec3 sunT = transmittanceToSpace(x, sun);
                lum += throughput * scatter * sunT * ISOTROPIC * integral;
                frac += throughput * scatter * integral;
                throughput *= stepT;
            }
            if (tGround > 0.0) {
                // The ground (albedo `albedo`, Lambertian) lit by the sun.
                vec3 g = p + dir * tGround;
                vec3 n = normalize(g);
                lum += throughput * transmittanceToSpace(g, sun) * max(dot(n, sun), 0.0) * albedo / PI;
            }
            L2 += lum / float(N * N);
            f += frac * ISOTROPIC * 4.0 * PI / float(N * N);
        }
    }
    fragColor = vec4(L2 / (1.0 - min(f, vec3(0.99))), 1.0);
}
