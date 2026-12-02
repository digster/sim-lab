// The Mandelbulb, ray-marched by its distance estimate.
//
// z ↦ z^n + c in 3D, where "raising to a power" means: in spherical
// coordinates, raise the radius to n and multiply both angles by n (White
// and Nylander, 2009). A point c is inside if its orbit stays bounded. There
// is no formula for the surface, but the same running derivative as the 2D
// distance estimate gives, at any point, a radius that the set does not
// reach: a ray can step forward that far safely (sphere tracing). See
// README.md.
//
// Provided by Sim Lab: fragCoord, iResolution, iTime, the orbit camera
// (inverseViewProjection, cameraPosition) and the [[params]]: power,
// breathe, iterations, detail, shadows, tint.

const int MAX_STEPS = 220;
const float FAR = 8.0;

float bulbPower() {
    // Breathing: the power drifts between 3 and 11.
    return breathe != 0 ? 7.0 + 4.0 * sin(iTime * 0.25) : power;
}

// Distance estimate to the Mandelbulb from p, and an orbit trap (the
// orbit's smallest |z|², which colours the surface by structure).
float distanceEstimate(vec3 p, out float trap) {
    float n = bulbPower();
    // The bulb's symmetry axis is z; the scene's "up" is y.
    vec3 c = p.xzy;
    vec3 z = c;
    float dr = 1.0;  // |dz/dc|, the running derivative
    float r = length(z);
    trap = 1e9;
    for (int i = 0; i < iterations; i++) {
        if (r > 2.0) {
            break;
        }
        float theta = acos(clamp(z.z / r, -1.0, 1.0));
        float phi = atan(z.y, z.x);
        dr = pow(r, n - 1.0) * n * dr + 1.0;
        float rn = pow(r, n);
        theta *= n;
        phi *= n;
        z = rn * vec3(sin(theta) * cos(phi), sin(theta) * sin(phi), cos(theta)) + c;
        r = length(z);
        trap = min(trap, dot(z, z));
    }
    // Hubbard-Douady: distance ≈ ½ · r · ln r / |dr|.
    return 0.5 * log(r) * r / dr;
}

float sceneDistance(vec3 p) {
    float trap;
    return distanceEstimate(p, trap);
}

// The surface normal: the distance field's gradient, from four samples on
// a tetrahedron (cheaper than six central differences).
vec3 normalAt(vec3 p, float h) {
    const vec2 k = vec2(1.0, -1.0);
    return normalize(
        k.xyy * sceneDistance(p + k.xyy * h) + k.yyx * sceneDistance(p + k.yyx * h)
        + k.yxy * sceneDistance(p + k.yxy * h) + k.xxx * sceneDistance(p + k.xxx * h));
}

// Soft shadow towards the light: how close a ray from p passes to the set,
// relative to how far it has gone (Quilez's penumbra estimate).
float softShadow(vec3 p, vec3 dir) {
    float lit = 1.0;
    float t = 0.01;
    for (int i = 0; i < 64; i++) {
        float d = sceneDistance(p + dir * t);
        lit = min(lit, 10.0 * d / t);
        t += clamp(d, 0.005, 0.2);
        if (lit < 0.001 || t > 4.0) {
            break;
        }
    }
    return clamp(lit, 0.0, 1.0);
}

// The backdrop, in display values (converted to linear light below).
vec3 background(vec3 dir) {
    float up = dir.y * 0.5 + 0.5;
    return mix(vec3(0.03, 0.03, 0.05), vec3(0.16, 0.18, 0.25), up * up);
}

void main() {
    // A ray from the camera through this pixel: unproject the far plane
    // (clip space has y up, like fragCoord).
    vec2 ndc = fragCoord / iResolution.xy * 2.0 - 1.0;
    vec4 far = inverseViewProjection * vec4(ndc, 1.0, 1.0);
    vec3 origin = cameraPosition;
    vec3 dir = normalize(far.xyz / far.w - origin);

    // How close counts as a hit: about half a pixel's width at that
    // distance, so detail is spent where it can be seen.
    float pixelAngle = 1.0 / iResolution.y;
    vec3 col = background(dir);

    // Start where the ray enters the bounding sphere (radius 1.25).
    float b = dot(origin, dir);
    float disc = b * b - dot(origin, origin) + 1.25 * 1.25;
    if (disc > 0.0) {
        float t = max(0.0, -b - sqrt(disc));
        float tEnd = -b + sqrt(disc);
        int steps = 0;
        bool hit = false;
        float trap = 0.0;
        for (int i = 0; i < MAX_STEPS; i++) {
            vec3 p = origin + dir * t;
            float d = distanceEstimate(p, trap);
            float epsilon = pixelAngle * t / detail;
            if (d < epsilon) {
                hit = true;
                break;
            }
            t += d;
            steps = i;
            if (t > tEnd) {
                break;
            }
        }
        if (hit) {
            vec3 p = origin + dir * t;
            vec3 n = normalAt(p, max(pixelAngle * t / detail, 1e-4));
            vec3 light = normalize(vec3(0.6, 0.8, 0.4));
            float diffuse = max(dot(n, light), 0.0);
            float shadow = shadows != 0 && diffuse > 0.0 ? softShadow(p + n * 0.002, light) : 1.0;
            // Steps taken work as ambient occlusion: crevices need many.
            float occlusion = 1.0 - float(steps) / float(MAX_STEPS);
            occlusion *= occlusion;
            // Colour by the orbit trap: points whose orbit dives close to
            // the origin (deep structure) turn darker and cooler. Lighting
            // works in linear light, so the display colour is converted.
            vec3 base = pow(tint, vec3(2.2));
            vec3 deep = vec3(0.05, 0.12, 0.22);
            vec3 albedo = mix(deep, base, smoothstep(0.45, 1.25, trap));
            vec3 half_ = normalize(light - dir);
            float specular = pow(max(dot(n, half_), 0.0), 48.0) * shadow;
            col = albedo * (0.05 + 0.12 * max(n.y, 0.0)) * occlusion
                + albedo * diffuse * shadow * 1.4
                + vec3(0.25) * specular;
            // A rim of cool sky light on silhouettes.
            col += vec3(0.03, 0.05, 0.1) * pow(1.0 - max(dot(n, -dir), 0.0), 3.0) * occlusion;
        } else {
            col = pow(col, vec3(2.2));
        }
    } else {
        col = pow(col, vec3(2.2));
    }
    // Display: an exponential tone map, then back to display (gamma) values.
    col = 1.0 - exp(-col * 1.6);
    fragColor = vec4(pow(col, vec3(1.0 / 2.2)), 1.0);
}
