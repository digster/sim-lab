// The sandpile's surface: sand (or snow, or gravel) with a little grain,
// lit by the sun and sky; moving sand is drawn slightly lighter, since a
// sheared surface layer loosens and reflects more. Shadows: a short march
// through the height field towards the sun. The other views show where sand
// is moving, and the slope.

// Fraction of sunlight reaching a point: march towards the sun through the
// pile's heights; soft, from how closely the ray passes over the sand.
float sunlight(vec3 p) {
    vec3 l = sunDirection();
    float lit = 1.0;
    float t = 0.01;
    for (int i = 0; i < 40; i++) {
        vec3 q = p + l * t;
        vec2 uv = q.xz / SIZE + 0.5;
        if (q.y > 1.5 || any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) {
            break;
        }
        float above = q.y - textureLod(pile, uv, 0.0).x;
        lit = min(lit, clamp(above / (0.06 * t) + 0.5, 0.0, 1.0));
        t += 0.02 + 0.03 * t;
    }
    return lit;
}

layout(location = 0) in vec3 vWorld;
layout(location = 1) in vec3 vNormal;
layout(location = 2) in vec3 vCell;

void main() {
    vec3 n = normalize(vNormal);
    float slope = degrees(acos(clamp(n.y, -1.0, 1.0)));
    if (show == 2) {
        // Slope as grey, 0° black to 60° white, unlit (to measure).
        fragColor = vec4(vec3(clamp(slope / 60.0, 0.0, 1.0)), 1.0);
        return;
    }
    vec3 base = material == 1 ? vec3(0.8, 0.83, 0.88) : material == 2 ? vec3(0.34, 0.32, 0.3) : vec3(0.56, 0.42, 0.26);
    float grain = hash12(floor(vWorld.xz * 400.0)) - 0.5;
    vec3 albedo = base * (1.0 + 0.18 * grain);
    float floorTint = smoothstep(0.004, 0.0, vCell.x);
    albedo = mix(albedo, vec3(0.3, 0.29, 0.28), floorTint);
    albedo *= 1.0 + 0.12 * vCell.y;
    if (show == 1) {
        albedo = mix(albedo * 0.6, vec3(0.9, 0.2, 0.1), vCell.y);
    }
    vec3 sun = vec3(1.3, 1.2, 1.08) * max(dot(n, sunDirection()), 0.0) * sunlight(vWorld + n * 0.004);
    vec3 sky = vec3(0.2, 0.24, 0.32) * (0.55 + 0.45 * n.y);
    vec3 col = albedo * (sun + sky);
    // Snow glints.
    if (material == 1 && vCell.x > 0.004) {
        vec3 v = normalize(cameraPosition - vWorld);
        float glint = step(0.997, hash12(floor(vWorld.xz * 300.0))) * pow(max(dot(reflect(-v, n), sunDirection()), 0.0), 8.0);
        col += glint * 3.0;
    }
    fragColor = vec4(finish(col), 1.0);
}
