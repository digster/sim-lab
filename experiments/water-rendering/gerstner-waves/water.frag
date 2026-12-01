// Shading: Fresnel-weighted sky reflection, a sun glint, light scattered
// inside the wave body, and foam where crests pinch.

layout(location = 0) in vec3 vWorld;
layout(location = 1) in vec3 vNormal;
layout(location = 2) in float vCrest;

vec3 sky(vec3 dir, vec3 sun) {
    float up = clamp(dir.y, 0.0, 1.0);
    vec3 col = mix(vec3(0.66, 0.76, 0.86), vec3(0.18, 0.38, 0.64), pow(up, 0.45));
    float s = max(dot(dir, sun), 0.0);
    return col + vec3(1.0, 0.86, 0.62) * (pow(s, 1200.0) * 8.0 + pow(s, 10.0) * 0.3);
}

void main() {
    vec3 n = normalize(vNormal);
    vec3 view = normalize(cameraPosition - vWorld);
    float elevation = radians(sunHeight);
    vec3 sun = normalize(vec3(0.55 * cos(elevation), sin(elevation), -0.83 * cos(elevation)));

    float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(n, view), 0.0), 5.0);
    vec3 reflected = sky(reflect(-view, n), sun);

    // Light passing through thin crests turns them green-blue.
    float thickness = clamp(vWorld.y / max(wavelength * 0.06, 0.001) + 0.5, 0.0, 1.0);
    vec3 scatter = deep + vec3(0.0, 0.16, 0.14) * thickness * max(dot(view, -sun) + 0.6, 0.0);

    vec3 col = mix(scatter, reflected, fresnel);

    if (foam != 0) {
        float f = smoothstep(0.55, 0.95, vCrest * (0.9 + 0.1 * sin(vWorld.x * 3.1 + vWorld.z * 2.3)));
        col = mix(col, vec3(0.92, 0.95, 0.97), f * 0.8);
    }

    // Distance haze towards the horizon colour.
    float dist = length(cameraPosition - vWorld);
    vec3 horizon = sky(normalize(vec3(-view.x, 0.0, -view.z)), sun);
    col = mix(col, horizon, 1.0 - exp(-dist * 0.0045));

    col = col / (col + vec3(0.6)) * 1.6;
    fragColor = vec4(col, 1.0);
}
