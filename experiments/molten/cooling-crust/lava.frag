// Cooling crust: the surface of a lava lake or a slow flow, worked out from
// position and time (no simulation).
//
// Molten basalt at about 1150 °C loses heat fastest at its surface, which
// freezes into a skin of dark rock while the inside stays liquid. The flow
// keeps breaking that skin into plates; where they pull apart, the hot
// interior shows in the cracks and glows, and freezes over again.
//
// The plates are cells of a Voronoi pattern drifting with the flow, warped
// by noise. A point's temperature depends on its distance from the nearest
// crack: in the crack, the core temperature; under the crust, falling off
// over `crust` towards the surface temperature, which is lower for older
// plates (each plate's age comes from a hash and grows as it drifts). The
// glow is a blackbody at that temperature (emissivity 0.9); the crust is
// rough, dark basalt, raised a little at the plates' middles, lit by a dim
// night sky and by the glow around it. Shared code in ../shared/heat.glsl.

vec2 hash22(vec2 p) {
    float n = hash12(p);
    return vec2(n, hash12(p + n * 17.17));
}

// Distance to the nearest crack (in plate units) and the plate's id.
float crack(vec2 q, out vec2 id) {
    vec2 g = floor(q);
    float f1 = 1e9;
    float f2 = 1e9;
    id = g;
    for (int y = -1; y <= 1; y++) {
        for (int x = -1; x <= 1; x++) {
            vec2 cell = g + vec2(x, y);
            // Plates jostle a little as they drift.
            vec2 centre = cell + 0.5 + 0.35 * sin(iTime * 0.2 * flow + 6.283 * hash22(cell));
            float d = length(q - centre);
            if (d < f1) {
                f2 = f1;
                f1 = d;
                id = cell;
            } else if (d < f2) {
                f2 = d;
            }
        }
    }
    return 0.5 * (f2 - f1);
}

// The plate pattern at a point of the surface: plate coordinates drifting
// with the flow and warped, so plates are irregular.
vec2 plateSpace(vec2 xz) {
    vec2 q = xz * 1.3 + vec2(iTime * 0.08 * flow, 0.0);
    return q + 0.35 * vec2(noise(q * 1.7), noise(q * 1.7 + 9.0));
}

float temperatureAt(vec2 xz) {
    vec2 id;
    float d = crack(plateSpace(xz), id);
    // Older plates have cooled further.
    float age = fract(hash12(id) + iTime * 0.01 * flow);
    float surface = mix(core - 600.0, core - 900.0, age);
    float t = mix(core, surface, smoothstep(0.0, crust * 0.3 + 0.01, d));
    // Fine variation in the crust's skin.
    return t - 60.0 * noise(xz * 9.0) * smoothstep(0.01, 0.05, d);
}

// Height of the crust: plates rise a little away from the cracks.
float heightAt(vec2 xz) {
    vec2 id;
    float d = crack(plateSpace(xz), id);
    return 0.12 * smoothstep(0.0, 0.25, d) + 0.03 * noise(xz * 6.0);
}

void main() {
    Ray ray = cameraRay(fragCoord);
    if (ray.dir.y >= -0.01) {
        fragColor = vec4(finish(workshop(ray.dir) * 0.3), 1.0);
        return;
    }
    float t = -ray.origin.y / ray.dir.y;
    vec2 xz = (ray.origin + ray.dir * t).xz;
    float e = 0.01;
    float h = heightAt(xz);
    vec3 n = normalize(vec3(h - heightAt(xz + vec2(e, 0.0)), e, h - heightAt(xz + vec2(0.0, e))));
    float T = temperatureAt(xz);
    if (show == 1) {
        fragColor = vec4(vec3(clamp((T - 400.0) / 900.0, 0.0, 1.0)), 1.0);
        return;
    }
    vec3 emitted = glow(T, 0.9);
    // Basalt: dark, a little glossy where fresh. Lit by the night sky and,
    // from below and around, by the glow of nearby cracks.
    vec3 basalt = vec3(0.05, 0.045, 0.045) * (0.7 + 0.6 * noise(xz * 20.0));
    vec3 sky = vec3(0.18, 0.2, 0.28) * (0.5 + 0.5 * n.y);
    vec3 around = glow(core - 150.0, 0.9) * 0.02 * (1.0 - n.y + 0.2);
    vec3 col = basalt * (sky + around) + emitted;
    // Fade into the dark far away.
    col = mix(col, workshop(ray.dir) * 0.3, smoothstep(15.0, 40.0, t));
    fragColor = vec4(finish(col), 1.0);
}
