// The Isosurfaces field in GLSL, for sphere tracing: the same three shapes
// and the same formulas as field.ts (read that file's comments). Keep the
// two in step.
//
// Function arguments are not named after the algorithm's parameters
// (`shape`, `animate`): parameters are visible everywhere in the shader.

const float HALF = 1.2;

float smoothMin(float a, float b, float k) {
    float h = max(k - abs(a - b), 0.0) / k;
    return min(a, b) - h * h * k * 0.25;
}

// Blobs: radius, then per axis an amplitude, a rate and a phase.
float blobs(vec3 p, float when) {
    const float R[5] = float[5](0.42, 0.36, 0.33, 0.30, 0.28);
    const vec3 A[5] = vec3[5](vec3(0.45, 0.30, 0.40), vec3(0.40, 0.45, 0.30), vec3(0.35, 0.40, 0.45), vec3(0.45, 0.25, 0.40), vec3(0.30, 0.45, 0.35));
    const vec3 W[5] = vec3[5](vec3(0.7, 0.9, 0.5), vec3(0.6, 0.4, 0.8), vec3(0.9, 0.7, 0.6), vec3(0.5, 1.1, 0.7), vec3(1.0, 0.6, 0.9));
    const vec3 P[5] = vec3[5](vec3(0.0, 1.0, 2.0), vec3(2.1, 0.3, 4.0), vec3(4.2, 2.5, 1.1), vec3(1.3, 4.4, 3.3), vec3(5.0, 1.7, 5.6));
    float d = 0.0;
    for (int i = 0; i < 5; i++) {
        vec3 c = A[i] * sin(W[i] * when + P[i]);
        float s = length(p - c) - R[i];
        d = i == 0 ? s : smoothMin(d, s, 0.35);
    }
    return d;
}

// The machined part's rotation at a time (Rodrigues, about a tilted axis).
mat3 partRotation(float when) {
    vec3 u = normalize(vec3(1.0, 2.0, 0.5));
    float angle = 0.4 + 0.25 * when;
    float c = cos(angle);
    float s = sin(angle);
    float k = 1.0 - c;
    // Columns.
    return mat3(
        c + u.x * u.x * k, u.y * u.x * k + u.z * s, u.z * u.x * k - u.y * s,
        u.x * u.y * k - u.z * s, c + u.y * u.y * k, u.z * u.y * k + u.x * s,
        u.x * u.z * k + u.y * s, u.y * u.z * k - u.x * s, c + u.z * u.z * k);
}

float part(vec3 p, float when) {
    // Into the part's frame: the transpose of its rotation.
    vec3 q = p * partRotation(when);
    vec3 d = abs(q) - vec3(0.72);
    float box = length(max(d, 0.0)) + min(max(d.x, max(d.y, d.z)), 0.0);
    float ball = length(q) - 1.1;
    float holes = sqrt(min(dot(q.yz, q.yz), min(dot(q.zx, q.zx), dot(q.xy, q.xy)))) - 0.34;
    return max(max(box, ball), -holes);
}

float gyroid(vec3 p, float when) {
    float f = 6.28318530718 / 0.9;
    vec3 a = f * p;
    float g = sin(a.x) * cos(a.y) + sin(a.y) * cos(a.z) + sin(a.z) * cos(a.x);
    float shell = abs(g) / (f * 1.5) - (0.045 + 0.03 * sin(0.5 * when));
    return max(shell, length(p) - 1.05);
}

float fieldAt(vec3 p, int kind, float when) {
    if (kind == 1) return part(p, when);
    if (kind == 2) return gyroid(p, when);
    return blobs(p, when);
}

// The surface colour, lighting and background both views share (view.ts
// has the same). The background is a display value, not tone mapped.
const vec3 BASE = vec3(0.78, 0.48, 0.28);
const vec3 BACKGROUND = vec3(0.09, 0.10, 0.12);
const vec3 SUN = vec3(-0.4995, 0.7992, 0.3347); // normalize(-0.5, 0.8, 0.335)

vec3 surfaceLight(vec3 n, vec3 v, vec3 base) {
    float key = max(dot(n, SUN), 0.0);
    float fill = 0.5 + 0.5 * n.y;
    vec3 h = normalize(SUN + v);
    float spec = pow(max(dot(n, h), 0.0), 48.0) * 0.3;
    return base * (1.15 * key + 0.3 * fill) + vec3(spec);
}

vec3 finish(vec3 c) {
    c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
    return pow(c, vec3(1.0 / 2.2));
}
