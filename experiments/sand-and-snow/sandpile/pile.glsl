// What the sandpile passes and the mesh share: the grid, reading the pile,
// the camera ray, and how the pile is lit.
//
// The buffer `pile` (256×256 cells over a square 3 units across) holds, per
// cell: x the height of sand, y whether the sand there is moving (1) or
// still (0), z how much sand landed there recently (for colour).

#define PILE(c) texelFetch(pile, clamp(c, ivec2(0), ivec2(N - 1)), 0)

const int N = 256;
const float SIZE = 3.0;
const float CELL = SIZE / 256.0;
const float PI = 3.14159265;

struct Ray {
    vec3 origin;
    vec3 dir;
};

// The camera ray through a pixel (bottom-left origin, in iResolution's
// units; in a buffer pass iMouse.xy is in the same units).
Ray cameraRay(vec2 pixel) {
    vec2 ndc = pixel / iResolution.xy * 2.0 - 1.0;
    vec4 far = inverseViewProjection * vec4(ndc, 1.0, 1.0);
    return Ray(cameraPosition, normalize(far.xyz / far.w - cameraPosition));
}

// The sand's height under a point of the square (0..1 coordinates).
float surfaceAt(vec2 uv) {
    return textureLod(pile, uv, 0.0).x;
}

// A low sun (25° up): lower than the flanks' angle, so a heap shades its own
// far side and casts a shadow.
vec3 sunDirection() {
    return normalize(vec3(-0.6, 0.35, 0.45));
}

vec3 skyColor(vec3 d) {
    return mix(vec3(0.46, 0.52, 0.6), vec3(0.14, 0.26, 0.5), pow(max(d.y, 0.0), 0.6));
}

float hash12(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}

vec3 finish(vec3 col) {
    col = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);
    return pow(col, vec3(1.0 / 2.2));
}
