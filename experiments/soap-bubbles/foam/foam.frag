// Foam: a cluster of bubbles sharing walls.
//
// Where two bubbles touch they share one film between them. Its shape is
// set by pressure: a smaller bubble has a higher pressure inside (Laplace:
// Δp = 4γ/r for a bubble's two surfaces), so the wall between two bubbles
// bulges into the larger one, as a spherical cap of curvature 1/r₁ − 1/r₂.
// Plateau's laws describe the result: films meet three at a time, at 120°,
// along lines (Plateau borders), and those lines meet four at a time.
//
// This draws the walls flat, on the **radical plane** of each pair of
// spheres: the plane where the two spheres' powers |p − c|² − r² are
// equal. That is exact for bubbles of equal size and close for similar
// sizes; a point belongs to the bubble whose power there is lowest (a
// "power diagram"), which keeps the cluster consistent however many
// bubbles overlap.
//
// A ray collects every film it crosses (outer surfaces where no other
// bubble is, and walls inside both of their bubbles but no third), sorts
// them by distance, and adds each film's reflection front to back, every
// film passing on what it does not reflect. Each film's thickness varies
// with height and slow swirls, so walls and outer surfaces show their own
// colours. Film reflections look straight up the studio (they are not
// traced through the rest of the cluster).

const int BUBBLES = 5;
const int MAX_FILMS = 24;

vec4 bubble(int i) {
    // Centre (xyz) and radius (w), bobbing gently.
    float t = iTime * 0.4;
    vec4 b;
    if (i == 0) {
        b = vec4(0.0, 0.0, 0.0, 0.9);
    } else if (i == 1) {
        b = vec4(1.05, 0.25, 0.1, 0.7);
    } else if (i == 2) {
        b = vec4(-0.95, 0.35, -0.2, 0.75);
    } else if (i == 3) {
        b = vec4(0.2, -0.85, 0.45, 0.6);
    } else {
        b = vec4(0.15, 0.85, -0.55, 0.55);
    }
    b.xyz += 0.04 * vec3(sin(t + float(i) * 1.7), sin(t * 1.3 + float(i)), cos(t * 0.9 + float(i) * 2.3));
    return b;
}

float power(vec3 p, vec4 b) {
    return dot(p - b.xyz, p - b.xyz) - b.w * b.w;
}

// Is p inside bubble i's cell: inside its sphere, and no other bubble's
// power lower there?
bool owns(vec3 p, int i, int count) {
    float own = power(p, bubble(i));
    if (own > 0.0) {
        return false;
    }
    for (int k = 0; k < BUBBLES; k++) {
        if (k < count && k != i && power(p, bubble(k)) < own - 1e-5) {
            return false;
        }
    }
    return true;
}

// Is p outside every bubble?
bool outside(vec3 p, int count) {
    for (int k = 0; k < BUBBLES; k++) {
        if (k < count && power(p, bubble(k)) < -1e-5) {
            return false;
        }
    }
    return true;
}

// Film thickness (nm): thicker low down, swirled; walls between bubbles
// (`wall`) are a little thicker, as shared films are.
float thickness(vec3 p, bool wall) {
    float h = mix(thinnest, thinnest + 700.0, smoothstep(1.4, -1.4, p.y));
    float s = noise(p * 2.5 + vec3(0.0, iTime * 0.12, 0.0)) + 0.5 * noise(p * 6.0 - vec3(iTime * 0.08));
    return h * (1.0 + 0.6 * (s - 0.75)) * (wall ? 1.3 : 1.0);
}

void main() {
    Ray ray = cameraRay(fragCoord);
    int count = clamp(bubbles, 1, BUBBLES);
    // Every film along the ray: distance, normal, and whether it is a wall.
    float ts[MAX_FILMS];
    vec3 ns[MAX_FILMS];
    float walls[MAX_FILMS];
    int found = 0;
    for (int i = 0; i < BUBBLES; i++) {
        if (i >= count) {
            break;
        }
        vec4 b = bubble(i);
        // Outer surfaces: on sphere i, outside every other bubble.
        vec2 hits = sphereHits(ray, b.xyz, b.w);
        for (int k = 0; k < 2; k++) {
            float t = k == 0 ? hits.x : hits.y;
            vec3 p = ray.origin + ray.dir * t;
            if (t > 0.0 && found < MAX_FILMS) {
                // Outside the others (its own sphere's power is 0 here).
                bool exposed = true;
                for (int j = 0; j < BUBBLES; j++) {
                    if (j < count && j != i && power(p, bubble(j)) < 0.0) {
                        exposed = false;
                    }
                }
                if (exposed) {
                    ts[found] = t;
                    ns[found] = (p - b.xyz) / b.w;
                    walls[found] = 0.0;
                    found++;
                }
            }
        }
        // Walls: the radical plane with each later bubble j, where p lies
        // in both spheres and no third bubble claims it.
        for (int j = i + 1; j < BUBBLES; j++) {
            if (j >= count) {
                break;
            }
            vec4 c = bubble(j);
            // power_i(p) = power_j(p)  ⇔  2 (c_j − c_i)·p = |c_j|² − |c_i|² − r_j² + r_i².
            vec3 n = 2.0 * (c.xyz - b.xyz);
            float k = dot(c.xyz, c.xyz) - dot(b.xyz, b.xyz) - c.w * c.w + b.w * b.w;
            float denom = dot(n, ray.dir);
            if (abs(denom) < 1e-6) {
                continue;
            }
            float t = (k - dot(n, ray.origin)) / denom;
            vec3 p = ray.origin + ray.dir * t;
            if (t > 0.0 && found < MAX_FILMS && power(p, b) < 0.0 && owns(p, i, count)) {
                ts[found] = t;
                ns[found] = normalize(n);
                walls[found] = 1.0;
                found++;
            }
        }
    }
    // Sort the films by distance (insertion sort; there are few).
    for (int a = 1; a < MAX_FILMS; a++) {
        if (a >= found) {
            break;
        }
        float t = ts[a];
        vec3 n = ns[a];
        float w = walls[a];
        int b = a - 1;
        while (b >= 0 && ts[b] > t) {
            ts[b + 1] = ts[b];
            ns[b + 1] = ns[b];
            walls[b + 1] = walls[b];
            b--;
        }
        ts[b + 1] = t;
        ns[b + 1] = n;
        walls[b + 1] = w;
    }
    // Front to back: each film reflects some light and passes the rest.
    vec3 col = vec3(0.0);
    vec3 through = vec3(1.0);
    for (int f = 0; f < MAX_FILMS; f++) {
        if (f >= found) {
            break;
        }
        vec3 n = ns[f];
        if (dot(n, ray.dir) > 0.0) {
            n = -n;
        }
        vec3 p = ray.origin + ray.dir * ts[f];
        bool wall = walls[f] > 0.5;
        vec3 R = soapFilm(thickness(p, wall), -dot(ray.dir, n));
        col += through * R * environment(reflect(ray.dir, n));
        through *= 1.0 - R;
    }
    col += through * environment(ray.dir);
    if (show == 1) {
        // How many films each pixel looks through.
        fragColor = vec4(vec3(float(found) / 10.0), 1.0);
        return;
    }
    fragColor = vec4(finish(col), 1.0);
}
