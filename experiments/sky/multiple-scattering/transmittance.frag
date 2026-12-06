// Hillaire's sky, table 1 of 3: transmittance to space (see tables.glsl),
// worked out once (and again when the haze changes): 40 steps from the
// point to the top of the atmosphere, summing extinction (air, aerosols
// and ozone), then e^(−depth).

void main() {
    if (iStep > 0) {
        fragColor = texelFetch(transmittance, ivec2(fragCoord), 0);
        return;
    }
    vec2 uv = fragCoord / iResolution.xy;
    float h = uv.y * uv.y * ATMOSPHERE;
    float mu = uv.x * 2.0 - 1.0;
    vec3 p = vec3(0.0, R_GROUND + h, 0.0);
    vec3 dir = vec3(sqrt(max(1.0 - mu * mu, 0.0)), mu, 0.0);
    if (raySphere(p, dir, R_GROUND).x > 0.0) {
        fragColor = vec4(0.0, 0.0, 0.0, 1.0);
        return;
    }
    float len = raySphere(p, dir, R_TOP).y;
    vec3 depth = vec3(0.0);
    const int STEPS = 40;
    float ds = len / float(STEPS);
    for (int i = 0; i < STEPS; i++) {
        depth += extinction(length(p + dir * (float(i) + 0.5) * ds) - R_GROUND, true) * ds;
    }
    fragColor = vec4(exp(-depth), 1.0);
}
