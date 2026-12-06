// Hydraulic erosion, the surface. The land is coloured by height and slope
// (../shared/land.glsl) and darkened where wet; water deeper than a few
// millimetres covers it, clear blue-green where deep and brown where it
// carries silt, reflecting the sky at grazing angles. The other views show
// the simulation's fields: water depth, sediment carried, and how far the
// ground has been lowered (red) or raised (blue) from where it started.

layout(location = 0) in vec3 vWorld;
layout(location = 1) in vec3 vNormal;
layout(location = 2) in vec3 vCell;
layout(location = 3) in vec2 vUV;

void main() {
    vec3 n = normalize(vNormal);
    float b = vCell.x;
    float d = vCell.y;
    float s = vCell.z;
    vec3 dir = normalize(vWorld - cameraPosition);
    vec3 col;
    if (show == 1) {
        col = mix(vec3(0.02), vec3(0.2, 0.5, 1.0), clamp(sqrt(d / 0.08), 0.0, 1.0)) * (0.4 + 0.6 * max(dot(n, sunDirection()), 0.0));
    } else if (show == 2) {
        col = mix(vec3(0.02), vec3(1.0, 0.7, 0.3), clamp(sqrt(s / 0.01), 0.0, 1.0)) * (0.4 + 0.6 * max(dot(n, sunDirection()), 0.0));
    } else if (show == 3) {
        // Change since the start: red lowered, blue raised, up to ±1.
        float change = b - startingHeight((floor(vUV * 255.0 + 0.5) + 0.5) / 256.0);
        float t = clamp(change, -1.0, 1.0);
        vec3 tint = t < 0.0 ? mix(vec3(0.6), vec3(0.85, 0.15, 0.1), -t) : mix(vec3(0.6), vec3(0.1, 0.3, 0.9), t);
        col = tint * (0.25 + 0.75 * max(dot(n, sunDirection()), 0.0));
    } else {
        float wet = smoothstep(0.001, 0.008, d);
        col = lightLand(landColor(b / PEAK, n, wet), n);
        // Water: absorbs with depth, clouded by silt.
        float cover = smoothstep(0.008, 0.03, d);
        float silt = clamp(s / max(d, 1e-4) * 4.0, 0.0, 1.0);
        vec3 body = mix(vec3(0.03, 0.16, 0.22), vec3(0.3, 0.22, 0.12), silt);
        vec3 under = mix(col, body, 1.0 - exp(-d * 60.0));
        float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(-dir, n), 0.0), 5.0);
        vec3 sky = skyColor(reflect(dir, n));
        float glint = pow(max(dot(reflect(dir, n), sunDirection()), 0.0), 200.0) * 4.0;
        col = mix(col, mix(under, sky, fresnel) + glint, cover);
    }
    col = haze(col, dir, length(vWorld - cameraPosition));
    fragColor = vec4(finish(col), 1.0);
}
