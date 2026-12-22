// The canvas under a lamp from the upper left: the colour of the mixture, by
// Kubelka and Munk, on a toned ground, and the light on its ridges.

vec4 paintAt(ivec2 p) {
    return texelFetch(paint, clamp(p, ivec2(0), ivec2(SHEET) - 1), 0);
}
vec4 smoothPaint(vec2 q) {
    vec2 t = q - 0.5;
    ivec2 i = ivec2(floor(t));
    vec2 f = t - vec2(i);
    return mix(mix(paintAt(i), paintAt(i + ivec2(1, 0)), f.x), mix(paintAt(i + ivec2(0, 1)), paintAt(i + ivec2(1, 1)), f.x), f.y);
}
/** Height of the surface: paint on the weave of the canvas, which thick paint hides. */
float surface(vec2 q) {
    float h = dot(smoothPaint(q), vec4(1.0));
    float weave = 0.5 + 0.25 * sin(q.x * 1.9) + 0.25 * sin(q.y * 1.9);
    return h + 0.10 * weave * exp(-2.5 * h);
}
void main() {
    vec2 q = toSheet(fragCoord, iResolution.xy);
    vec2 edge = abs(q - 0.5 * SHEET) - 0.5 * SHEET;
    if (max(edge.x, edge.y) > 0.0) {
        fragColor = vec4(table(q), 1.0);
        return;
    }
    vec4 c = smoothPaint(q);
    float h = surface(q);
    vec2 slope = 0.5 * vec2(surface(q + vec2(1.0, 0.0)) - surface(q - vec2(1.0, 0.0)), surface(q + vec2(0.0, 1.0)) - surface(q - vec2(0.0, 1.0)));
    if (show == 1) {
        // How thick it lies.
        float t = clamp(h * 0.7, 0.0, 1.0);
        fragColor = vec4(mix(mix(vec3(0.10, 0.12, 0.2), vec3(0.25, 0.5, 0.75), smoothstep(0.0, 0.4, t)), vec3(0.98, 0.93, 0.75), smoothstep(0.4, 1.0, t)), 1.0);
        return;
    }
    vec3 ground = vec3(0.72, 0.58, 0.40) * (0.9 + 0.2 * smoothNoise(q * 0.6));
    vec3 colour_ = mixed(3, c * 5.0, ground);
    if (show == 2) {
        // The same amounts, as if the colours on the screen were mixed instead of the paints.
        vec3 sum = vec3(0.0);
        for (int i = 0; i < 4; i++) sum += c[i] * mixed(3, vec4(i == 0, i == 1, i == 2, i == 3) * 5.0, ground);
        float all = dot(c, vec4(1.0));
        colour_ = mix(ground, sum / max(all, 1e-4), smoothstep(0.0, 0.25, all));
    }
    vec3 n = normalize(vec3(-slope * relief * 5.0, 1.0));
    vec3 lamp = normalize(vec3(-0.55, 0.65, 0.75));
    float light = max(dot(n, lamp), 0.0) / lamp.z;
    float gleam = pow(max(dot(n, normalize(lamp + vec3(0.0, 0.0, 1.0))), 0.0), 70.0);
    float flat_ = pow(max(normalize(lamp + vec3(0.0, 0.0, 1.0)).z, 0.0), 70.0);
    colour_ = colour_ * (0.30 + 0.70 * light) + 0.20 * max(gleam - flat_, 0.0) * smoothstep(0.02, 0.2, h);
    fragColor = vec4(pow(clamp(colour_, 0.0, 1.0), vec3(1.0 / 1.5)), 1.0);
}
