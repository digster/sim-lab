// Real lenses, traced surface by surface. The numbers are lens.ts's (a test
// checks that they match): for each surface its radius, the distance to the
// next, and the index and Abbe number of what follows it; then its width.
// Millimetres, front to back, with z running from the scene to the film.

const vec4 SURFACE[50] = vec4[50](
    vec4(51.5, 5.0, 1.517, 64.2),
    vec4(-51.5, 3.0, 1.0, 0.0),
    vec4(0.0, 0.0, 1.0, 0.0),
    vec4(31.4, 6.0, 1.517, 64.2),
    vec4(-22.85, 2.0, 1.673, 32.2),
    vec4(-64.1, 3.0, 1.0, 0.0),
    vec4(0.0, 0.0, 1.0, 0.0),
    vec4(22.014, 3.259, 1.6204, 60.3),
    vec4(-435.76, 6.008, 1.0, 0.0),
    vec4(-22.213, 1.0, 1.62, 36.4),
    vec4(20.292, 2.4, 1.0, 0.0),
    vec4(0.0, 2.35, 1.0, 0.0),
    vec4(79.684, 2.952, 1.6204, 60.3),
    vec4(-18.395, 0.0, 1.0, 0.0),
    vec4(29.475, 3.76, 1.67, 47.1),
    vec4(84.83, 0.12, 1.0, 0.0),
    vec4(19.275, 4.025, 1.67, 47.1),
    vec4(40.77, 3.275, 1.699, 30.1),
    vec4(12.75, 5.705, 1.0, 0.0),
    vec4(0.0, 4.5, 1.0, 0.0),
    vec4(-14.495, 1.18, 1.603, 38.0),
    vec4(40.77, 6.065, 1.658, 57.3),
    vec4(-20.385, 0.19, 1.0, 0.0),
    vec4(437.065, 3.22, 1.717, 48.0),
    vec4(-39.73, 0.0, 1.0, 0.0),
    vec4(35.98738, 1.21638, 1.54, 59.7),
    vec4(11.69718, 9.9957, 1.0, 0.0),
    vec4(13.08714, 5.12622, 1.772, 49.6),
    vec4(-22.63294, 1.76924, 1.617, 36.6),
    vec4(71.05802, 0.8184, 1.0, 0.0),
    vec4(0.0, 2.27766, 1.0, 0.0),
    vec4(-9.58584, 2.43254, 1.617, 36.6),
    vec4(-11.28864, 0.11506, 1.0, 0.0),
    vec4(-166.7765, 3.09606, 1.713, 53.9),
    vec4(-7.5911, 1.32682, 1.805, 25.4),
    vec4(-16.7662, 3.98068, 1.0, 0.0),
    vec4(-7.70286, 1.21638, 1.617, 36.6),
    vec4(-11.97328, 0.0, 1.0, 0.0),
    vec4(30.2249, 0.8335, 1.62, 60.3),
    vec4(11.3931, 7.4136, 1.0, 0.0),
    vec4(75.2019, 1.0654, 1.639, 55.4),
    vec4(8.3349, 11.1549, 1.0, 0.0),
    vec4(9.5882, 2.0054, 1.654, 39.6),
    vec4(43.8677, 5.3895, 1.0, 0.0),
    vec4(0.0, 1.4163, 1.0, 0.0),
    vec4(29.4541, 2.1934, 1.517, 64.2),
    vec4(-5.2265, 0.9714, 1.805, 25.4),
    vec4(-14.2884, 0.0627, 1.0, 0.0),
    vec4(-22.3726, 0.94, 1.673, 32.2),
    vec4(-15.0404, 0.0, 1.0, 0.0));
const float WIDTH[50] = float[50](22.0, 22.0, 20.0, 22.0, 22.0, 22.0, 20.0, 19.0, 19.0, 10.2, 10.2, 9.0, 15.0, 15.0, 25.2, 25.2, 23.0, 23.0, 18.0, 17.1, 17.0, 20.0, 20.0, 20.0, 20.0, 23.716, 17.996, 12.364, 9.812, 9.152, 8.756, 8.184, 9.152, 10.648, 11.44, 12.276, 13.42, 17.996, 30.34, 20.68, 17.8, 13.42, 9.02, 8.14, 6.08, 5.96, 5.84, 5.96, 5.96, 6.52);
// Where each lens starts in the lists, how many surfaces it has, and which is the iris.
const int START[6] = int[6](0, 3, 7, 14, 25, 38);
const int COUNT[6] = int[6](3, 4, 7, 11, 13, 12);
const int IRIS[6] = int[6](2, 3, 4, 5, 5, 6);

// A glass's index at a wavelength (micrometres): Cauchy's law through the
// yellow line, with the spread its Abbe number gives (`dispersion` times over).
float indexAt(vec4 f, float wave) {
    if (f.w == 0.0) {
        return f.z;
    }
    float B = (f.z - 1.0) / f.w / (1.0 / (0.4861 * 0.4861) - 1.0 / (0.6563 * 0.6563));
    return f.z + dispersion * B * (1.0 / (wave * wave) - 1.0 / (0.5876 * 0.5876));
}

struct Ideal {
    float focal;
    float film;      // from the last surface to the film, focused at `distance`
    float entrance;  // the iris seen from the front: how far behind the first surface, and how much larger
    float entranceSize;
    float leaving;   // and seen from the film: how far behind the last surface, and how much larger
    float leavingSize;
    float depth;     // first surface to last
};

// One gentle ray (height y, slope u) through surfaces first..last.
vec2 gentle(vec2 yu, int first, int last, float n1) {
    for (int i = first; i <= last; i++) {
        vec4 f = SURFACE[i];
        float curve = f.x == 0.0 ? 0.0 : 1.0 / f.x;
        yu.y = (n1 * yu.y - yu.x * curve * (f.z - n1)) / f.z;
        if (i < last) {
            yu.x += yu.y * f.y;
        }
        n1 = f.z;
    }
    return yu;
}

// The same, backwards from the iris to the front.
vec2 gentleBack(vec2 yu, int first, int iris) {
    for (int i = iris - 1; i >= first; i--) {
        vec4 f = SURFACE[i];
        float n1 = i == first ? 1.0 : SURFACE[i - 1].z;
        yu.x -= yu.y * f.y;
        yu.y = (f.z * yu.y + yu.x * (f.x == 0.0 ? 0.0 : 1.0 / f.x) * (f.z - n1)) / n1;
    }
    return yu;
}

Ideal idealLens(int which, float distance) {
    int first = START[which];
    int last = first + COUNT[which] - 1;
    int iris = first + IRIS[which];
    Ideal p;
    p.depth = 0.0;
    for (int i = first; i < last; i++) {
        p.depth += SURFACE[i].y;
    }
    vec2 far = gentle(vec2(1.0, 0.0), first, last, 1.0);
    p.focal = -1.0 / far.y;
    vec2 near = gentle(vec2(distance * 1e-3, 1e-3), first, last, 1.0);
    p.film = -near.x / near.y;
    vec2 c = gentleBack(vec2(0.0, 1.0), first, iris);
    p.entrance = -c.x / c.y;
    vec2 e = gentleBack(vec2(1.0, 0.0), first, iris);
    p.entranceSize = e.x + e.y * p.entrance;
    vec2 a = gentle(vec2(0.0, 1.0), iris, last, SURFACE[iris].z);
    p.leaving = -a.x / a.y;
    vec2 b = gentle(vec2(1.0, 0.0), iris, last, SURFACE[iris].z);
    p.leavingSize = b.x + b.y * p.leaving;
    return p;
}

// A ray from the film out through the lens (Kolb, Mitchell and Hanrahan,
// 1995). Coordinates: z = 0 at the front surface, growing towards the film.
// Returns false if a rim, the iris or total reflection stops it.
bool outThrough(int which, float irisRadius, int sides, float wave, float depth, inout vec3 o, inout vec3 d) {
    int first = START[which];
    int last = first + COUNT[which] - 1;
    float z = depth;
    float n1 = 1.0;
    for (int i = last; i >= first; i--) {
        vec4 f = SURFACE[i];
        vec3 n = vec3(0.0, 0.0, 1.0);
        float t;
        if (f.x == 0.0) {
            t = (z - o.z) / d.z;
        } else {
            vec3 oc = vec3(o.xy, o.z - z - f.x);
            float b = dot(oc, d);
            float q = b * b - dot(oc, oc) + f.x * f.x;
            if (q < 0.0) {
                return false;
            }
            q = sqrt(q);
            // Going forwards (d.z < 0), the vertex is the far side of the sphere when its centre is behind.
            t = f.x > 0.0 ? -b + q : -b - q;
            n = (oc + d * t) / f.x;
        }
        o += d * t;
        if (i == first + IRIS[which]) {
            if (!insideIris(o.xy / irisRadius, sides)) {
                return false;
            }
        } else if (dot(o.xy, o.xy) > 0.25 * WIDTH[i] * WIDTH[i]) {
            return false;
        }
        float n2 = i == first ? 1.0 : indexAt(SURFACE[i - 1], wave);
        if (abs(n2 - n1) > 1e-5) {
            n = dot(n, d) > 0.0 ? -n : n;
            vec3 r = refract(d, n, n1 / n2);
            if (dot(r, r) < 0.5) {
                return false;
            }
            d = normalize(r);
        }
        n1 = n2;
        if (i > first) {
            z -= SURFACE[i - 1].y;
        }
    }
    return true;
}
