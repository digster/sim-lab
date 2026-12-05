// Flowing lava, the surface: lava glows at its temperature (a blackbody,
// emissivity 0.95) under a crust that darkens it as it cools; the ground is
// dark rock, lit by a dusk sky and by the glow of lava nearby.

layout(location = 0) in vec2 vUV;
layout(location = 1) in vec3 vWorld;

float surfaceAt(vec2 uv) {
    return ground(uv) + textureLod(lava, uv, 0.0).x;
}

void main() {
    float e = 1.0 / float(CELLS);
    float w = SIZE / float(CELLS);
    vec3 n = normalize(vec3(surfaceAt(vUV - vec2(e, 0.0)) - surfaceAt(vUV + vec2(e, 0.0)), 2.0 * w,
        surfaceAt(vUV - vec2(0.0, e)) - surfaceAt(vUV + vec2(0.0, e))));
    vec4 s = textureLod(lava, vUV, 0.0);
    float depthHere = s.x;
    float T = s.y;
    if (show == 1) {
        fragColor = vec4(vec3(clamp((T - 20.0) / 1130.0, 0.0, 1.0)), 1.0);
        return;
    }
    if (show == 2) {
        fragColor = vec4(vec3(clamp(depthHere / 0.6, 0.0, 1.0)), 1.0);
        return;
    }
    vec3 dusk = normalize(vec3(0.5, 0.35, 0.6));
    vec3 light = vec3(0.35, 0.3, 0.32) * max(dot(n, dusk), 0.0) + vec3(0.06, 0.07, 0.1);
    vec3 rock = vec3(0.13, 0.11, 0.1) * (0.8 + 0.4 * noise(vWorld.xz * 4.0));
    vec3 col = rock * light;
    float covered = smoothstep(0.005, 0.03, depthHere);
    if (covered > 0.0) {
        // Crust: dark basalt that forms as the surface cools, broken by
        // glowing cracks where it is still hot underneath.
        float crust = smoothstep(1050.0, 850.0, T);
        float cracks = smoothstep(0.55, 0.9, noise(vWorld.xz * 6.0 + vec2(iTime * 0.05, 0.0)));
        vec3 basalt = vec3(0.05, 0.045, 0.045) * light;
        vec3 glowing = glow(T, 0.95) * mix(1.0, cracks * 0.6, crust);
        col = mix(col, basalt * crust + glowing, covered);
    }
    fragColor = vec4(finish(col), 1.0);
}
