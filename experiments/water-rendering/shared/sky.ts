// The sky both 3D seas are under: a gradient that warms round a low sun, the
// sun's disc, and the curve that turns light into screen colours.

export const SKY = `uniform vec3 sun;
uniform float exposure;
vec3 SUNLIGHT() { return mix(vec3(9.0, 4.2, 1.6), vec3(7.5, 6.9, 6.0), smoothstep(0.0, 0.45, sun.y)); }
vec3 sky(vec3 d) {
    float up = max(d.y, 0.0);
    float day = smoothstep(0.0, 0.45, sun.y);
    vec3 zenith = mix(vec3(0.07, 0.12, 0.27), vec3(0.11, 0.27, 0.62), day);
    vec3 horizon = mix(vec3(0.95, 0.52, 0.3), vec3(0.62, 0.76, 0.92), day);
    float near = max(dot(normalize(vec3(d.x, 0.02, d.z)), normalize(vec3(sun.x, 0.02, sun.z))), 0.0);
    horizon = mix(mix(vec3(0.42, 0.42, 0.55), vec3(0.55, 0.7, 0.88), day), horizon, 0.25 + 0.75 * near * near);
    vec3 c = mix(horizon, zenith, pow(up, 0.42));
    float s = max(dot(d, sun), 0.0);
    return c + SUNLIGHT() * (0.05 * pow(s, 12.0) + 0.16 * pow(s, 160.0));
}
vec3 disc(vec3 d) { return SUNLIGHT() * 40.0 * smoothstep(0.99985, 0.99993, dot(d, sun)); }
vec3 display(vec3 c) {
    c *= exposure;
    c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
    return pow(c, vec3(1.0 / 2.2));
}`;
