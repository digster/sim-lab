// What the cameras photograph, and the arithmetic they share. Lengths are in
// metres. Two scenes: a table at night with a few things on it and strings
// of small, very bright lights behind (out of focus, each paints the shape
// of the lens's opening), and a chart of straight lines (which show at once
// what a lens does to them).
//
// The camera is the app's orbit camera: where it stands and looks. How wide
// it sees is up to the film and the lens. The film is 24 mm high.

const float FILM = 24.0; // mm
const float PI = 3.14159265;

// ---------------------------------------------------------------- chance

// Integer hashing (Jarzynski and Olano's pcg3d, 2020): the same on every GPU.
uvec3 seedState;
vec3 dice() {
    seedState = seedState * 1664525u + 1013904223u;
    seedState.x += seedState.y * seedState.z;
    seedState.y += seedState.z * seedState.x;
    seedState.z += seedState.x * seedState.y;
    seedState ^= seedState >> 16u;
    seedState.x += seedState.y * seedState.z;
    seedState.y += seedState.z * seedState.x;
    seedState.z += seedState.x * seedState.y;
    return vec3(seedState >> 8u) / 16777216.0;
}
void startDice(vec2 pixel, int sampleNumber) {
    seedState = uvec3(uint(pixel.x), uint(pixel.y), uint(sampleNumber));
}
uint scramble(uint v) {
    v = v * 747796405u + 2891336453u;
    v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u;
    return (v >> 22u) ^ v;
}
float fixedDice(int i, int salt) {
    return float(scramble(uint(i) * 97u + scramble(uint(salt))) >> 8u) / 16777216.0;
}

// ---------------------------------------------------------------- the iris

// Whether a point (in units of the iris's radius) is inside an iris of
// `sides` blades (0: round).
bool insideIris(vec2 p, int sides) {
    if (sides < 3) {
        return dot(p, p) <= 1.0;
    }
    float sector = 2.0 * PI / float(sides);
    float a = atan(p.y, p.x) + 0.35;
    a = a - sector * floor(a / sector) - 0.5 * sector;
    return length(p) * cos(a) <= cos(0.5 * sector);
}

// ---------------------------------------------------------------- the scene

struct Hit {
    float t;
    vec3 n;
    vec3 colour;
    float shine;
    vec3 glow;
};

void hitBall(vec3 ro, vec3 rd, vec3 c, float r, vec3 colour, float shine, vec3 glow, inout Hit h) {
    vec3 oc = ro - c;
    float b = dot(oc, rd);
    float d = b * b - dot(oc, oc) + r * r;
    if (d < 0.0) {
        return;
    }
    float t = -b - sqrt(d);
    if (t > 1e-4 && t < h.t) {
        h = Hit(t, (oc + rd * t) / r, colour, shine, glow);
    }
}

// The table-top scene is laid out in units of 0.4 m: a close-up, which is
// where depth of field shows.
const float UNIT = 0.4;

const int LIGHTS = 42;
vec3 lightAt(int i) {
    float row = float(i % 3);
    float along = (float(i) + 0.8 * fixedDice(i, 1)) / float(LIGHTS);
    return vec3(mix(-7.5, 7.5, along), 0.2 + 1.25 * row + 0.9 * fixedDice(i, 2) - 0.35 * sin(along * PI * 3.0), -9.0 - 2.4 * row - 2.0 * fixedDice(i, 3));
}
vec3 lightColour(int i) {
    float k = fixedDice(i, 4);
    return k < 0.45 ? vec3(1.0, 0.62, 0.26) : k < 0.65 ? vec3(1.0, 0.22, 0.14) : k < 0.85 ? vec3(0.2, 0.5, 1.0) : vec3(0.25, 1.0, 0.45);
}

Hit cast(vec3 ro, vec3 rd, bool lights) {
    Hit h = Hit(1e9, vec3(0.0, 1.0, 0.0), vec3(0.0), 0.0, vec3(0.0));
    if (scene == 1) {
        // The chart: a wall square to the way the camera first looks.
        float t = (-0.2 - ro.z) / rd.z;
        if (t > 0.0) {
            vec2 p = (ro + rd * t).xy - vec2(0.0, 0.12);
            vec2 q = p / 0.06;
            vec2 e = abs(fract(q) - 0.5);
            float check = mod(floor(q.x) + floor(q.y), 2.0);
            vec3 c = mix(vec3(0.72), vec3(0.18), check);
            // Fine crosses in the squares show sharpness, and a red ring the middle.
            c = mix(c, vec3(0.95) - c, step(min(e.x, e.y), 0.035) * step(max(e.x, e.y), 0.3));
            c = mix(c, vec3(0.8, 0.1, 0.06), step(abs(length(p) - 0.05), 0.003));
            h = Hit(t, vec3(0.0, 0.0, 1.0), c, 0.0, vec3(0.0));
        }
        return h;
    }
    ro /= UNIT;
    if (rd.y < 0.0) {
        float t = -ro.y / rd.y;
        vec3 p = ro + rd * t;
        // A table of planks, ending before the lights.
        if (p.z > -2.6 && p.z < 3.5) {
            float plank = floor(p.x / 0.22);
            float gap = step(0.03, abs(fract(p.x / 0.22) - 0.5) * -1.0 + 0.5);
            float grain = 0.82 + 0.18 * sin(p.z * 9.0 + 5.0 * fixedDice(int(plank) + 50, 7) + 1.6 * sin(p.x * 60.0 + p.z * 2.0));
            vec3 c = mix(vec3(0.05, 0.03, 0.02), vec3(0.42, 0.25, 0.14) * (0.75 + 0.4 * fixedDice(int(plank) + 50, 8)) * grain, gap);
            h = Hit(t, vec3(0.0, 1.0, 0.0), c, 0.25, vec3(0.0));
        }
    }
    hitBall(ro, rd, vec3(-0.02, 0.17, 0.35), 0.17, vec3(0.75, 0.13, 0.08), 0.6, vec3(0.0), h);
    hitBall(ro, rd, vec3(0.42, 0.13, 0.75), 0.13, vec3(0.92, 0.88, 0.78), 0.3, vec3(0.0), h);
    hitBall(ro, rd, vec3(-0.52, 0.22, -0.55), 0.22, vec3(0.1, 0.3, 0.55), 0.6, vec3(0.0), h);
    hitBall(ro, rd, vec3(0.55, 0.26, -1.35), 0.26, vec3(0.2, 0.5, 0.25), 0.5, vec3(0.0), h);
    hitBall(ro, rd, vec3(-0.3, 0.08, 1.05), 0.08, vec3(0.9, 0.6, 0.1), 0.6, vec3(0.0), h);
    if (lights && rd.z < 0.0) {
        for (int i = 0; i < LIGHTS; i++) {
            hitBall(ro, rd, lightAt(i), 0.055, vec3(0.0), 0.0, lightColour(i) * 20.0, h);
        }
    }
    h.t *= UNIT;
    return h;
}

vec3 night(vec3 rd) {
    return mix(vec3(0.007, 0.008, 0.014), vec3(0.016, 0.019, 0.038), clamp(rd.y * 1.5 + 0.4, 0.0, 1.0));
}

const vec3 LAMP = vec3(-0.64, 1.04, 0.72);

// One lamp with a soft edge, and the light a dim room has everywhere.
vec3 shade(vec3 p, vec3 rd, Hit h) {
    if (scene == 1) {
        return h.colour;
    }
    vec3 to = LAMP + (dice() - 0.5) * 0.28 - p;
    float d2 = dot(to, to);
    vec3 l = to / sqrt(d2);
    float lit = max(dot(h.n, l), 0.0);
    if (lit > 0.0) {
        Hit s = cast(p + h.n * 1e-3, l, false);
        lit *= s.t * s.t < d2 ? 0.0 : 1.0;
    }
    vec3 key = vec3(1.0, 0.86, 0.68) * 1.1 / d2;
    vec3 c = h.colour * (key * lit + vec3(0.045, 0.05, 0.075) * (0.6 + 0.4 * h.n.y));
    vec3 r = reflect(rd, h.n);
    c += h.shine * lit * key * 0.7 * pow(max(dot(r, l), 0.0), 60.0);
    return c;
}

// The light coming back along a ray.
vec3 radiance(vec3 ro, vec3 rd) {
    Hit h = cast(ro, rd, true);
    if (h.t > 1e8) {
        return night(rd);
    }
    if (h.glow.x + h.glow.y + h.glow.z > 0.0) {
        return h.glow;
    }
    vec3 p = ro + rd * h.t;
    vec3 c = shade(p, rd, h);
    if (h.shine > 0.0) {
        // One mirror bounce, stronger at a glancing angle.
        float f = 0.04 + 0.96 * pow(1.0 - max(dot(-rd, h.n), 0.0), 5.0);
        vec3 r = reflect(rd, h.n);
        Hit m = cast(p + h.n * 1e-3, r, true);
        vec3 back = m.t > 1e8 ? night(r) : (m.glow.x + m.glow.y + m.glow.z > 0.0 ? min(m.glow, vec3(12.0)) : m.colour * 0.12);
        c += f * h.shine * back;
    }
    return c;
}

// ---------------------------------------------------------------- the camera

// Camera coordinates (x right, y up, looking along −z) into the world's.
vec3 toWorld(vec3 v) {
    return transpose(mat3(view)) * v;
}

// Film to screen: exposure, a filmic curve and the display's gamma.
vec3 develop(vec3 c) {
    c *= exp2(exposure);
    c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
    return pow(c, vec3(1.0 / 2.2));
}
