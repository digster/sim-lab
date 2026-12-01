// Gerstner waves: each wave moves surface points in circles (trochoids), so
// crests pinch and troughs widen. Positions and normals are summed per wave
// (GPU Gems, chapter 1, equations 9 and 12).
//
// Provided by Sim Lab: `position` and `uv` (the grid), `viewProjection`,
// `iTime`, and the params (steepness, wavelength, speed, ...).

layout(location = 0) out vec3 vWorld;
layout(location = 1) out vec3 vNormal;
layout(location = 2) out float vCrest;

const float PI = 3.14159265;
const float G = 9.81;
const int WAVES = 7;

void main() {
    vec2 p = position.xz;
    vec3 offset = vec3(0.0);
    vec3 normal = vec3(0.0, 1.0, 0.0);
    float crest = 0.0;

    float len = wavelength;
    float amp = wavelength * 0.035;
    float angle = 0.5;
    for (int i = 0; i < WAVES; i++) {
        vec2 dir = vec2(cos(angle), sin(angle));
        float k = 2.0 * PI / len;                         // wave number
        float c = sqrt(G / k);                            // phase speed
        float q = steepness / (k * amp * float(WAVES));   // per-wave steepness
        float f = k * dot(dir, p) - k * c * iTime * speed;
        float s = sin(f);
        float co = cos(f);

        offset += vec3(q * amp * dir.x * co, amp * s, q * amp * dir.y * co);
        float wa = k * amp;
        normal -= vec3(dir.x * wa * co, q * wa * s, dir.y * wa * co);
        crest += q * wa * s;

        len *= 0.74;
        amp *= 0.68;
        angle += 2.39996;   // golden angle
    }

    vWorld = vec3(p.x + offset.x, offset.y, p.y + offset.z);
    vNormal = normal;
    vCrest = crest;
    gl_Position = viewProjection * vec4(vWorld, 1.0);
}
