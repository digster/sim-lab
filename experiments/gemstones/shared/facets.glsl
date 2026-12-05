// Faceted cuts, for Diamond and Coloured Stones (both declare `cut` and
// `pavilion`). A cut stone is a convex polyhedron: the intersection of the
// half-spaces behind its facets, n·p ≤ w for each facet plane (n, w). So
// it needs no mesh: a ray enters where it has crossed every facet it is
// heading in through, and leaves at the first facet it heads out through.
//
// The planes are built from a cut's proportions, girdle radius 1:
//
// - Round brilliant (Tolkowsky's ideal proportions): a table 57% of the
//   diameter; 8 bezel facets at 34.5°, 8 star and 16 upper-girdle facets
//   above the girdle; a 16-sided girdle; 8 pavilion mains at `pavilion`
//   degrees (40.75° ideal) and 16 lower-girdle facets below. 73 planes.
// - Emerald cut (a step cut): a rectangle with cut corners, three steps of
//   facets above the girdle (50°, 35°, 20°) and three below, steeper to
//   shallower down to a keel. 58 planes.
//
// Each facet plane is placed through a point it must touch (the girdle, the
// table's edge, the end of the step above), so the facets meet where a cutter
// would put them.

const int BRILLIANT = 0;
const int EMERALD = 1;
const int MAX_FACETS = 73;
const float GIRDLE = 0.02; // half the girdle's thickness

// The planes of the current cut: filled once per pixel by buildCut().
vec4 planes[MAX_FACETS];
int facetCount;

// A facet plane at horizontal direction `azimuth`, its surface inclined
// `tilt` degrees from the girdle plane (up for crown facets, `down` for
// pavilion facets), through the point at distance `r` out and height `y`.
vec4 facetAt(float azimuth, float tilt, bool down, float r, float y) {
    float t = radians(tilt);
    vec3 n = vec3(sin(t) * cos(azimuth), down ? -cos(t) : cos(t), sin(t) * sin(azimuth));
    return vec4(n, dot(n, vec3(r * cos(azimuth), y, r * sin(azimuth))));
}

void buildCut() {
    int k = 0;
    if (cut == BRILLIANT) {
        float tableY = GIRDLE + (1.0 - 0.57) * tan(radians(34.5));
        planes[k++] = vec4(0.0, 1.0, 0.0, tableY);
        for (int i = 0; i < 8; i++) {
            float a = float(i) * PI / 4.0;
            planes[k++] = facetAt(a, 34.5, false, 1.0, GIRDLE);                 // bezels
            planes[k++] = facetAt(a + PI / 8.0, 21.7, false, 0.57, tableY);     // stars
            planes[k++] = facetAt(a, pavilion, true, 1.0, -GIRDLE);            // pavilion mains
        }
        for (int i = 0; i < 16; i++) {
            float a = (float(i) + 0.5) * PI / 8.0;
            planes[k++] = facetAt(a, 42.0, false, 1.0, GIRDLE);                 // upper girdle
            planes[k++] = vec4(cos(a), 0.0, sin(a), 1.0);                       // girdle
            planes[k++] = facetAt(a, pavilion + 1.5, true, 1.0, -GIRDLE);      // lower girdle
        }
    } else {
        // Outline: a 2 × 1.44 rectangle with its corners cut.
        const float CROWN_TILT[3] = float[3](50.0, 35.0, 20.0);
        const float CROWN_RISE[3] = float[3](0.096, 0.084, 0.06);
        float down[3] = float[3](pavilion + 12.0, pavilion + 4.0, pavilion - 4.0);
        const float DROP[3] = float[3](0.3, 0.25, 0.15);
        float tableY = GIRDLE + 0.24;
        planes[k++] = vec4(0.0, 1.0, 0.0, tableY);
        for (int i = 0; i < 8; i++) {
            float a = float(i) * PI / 4.0;
            float side = i % 4 == 0 ? 1.0 : (i % 4 == 2 ? 0.72 : 1.08);
            planes[k++] = vec4(cos(a), 0.0, sin(a), side);
            float r = side;
            float y = GIRDLE;
            for (int s = 0; s < 3; s++) {
                planes[k++] = facetAt(a, CROWN_TILT[s], false, r, y);
                r -= CROWN_RISE[s] / tan(radians(CROWN_TILT[s]));
                y += CROWN_RISE[s];
            }
            r = side;
            y = -GIRDLE;
            for (int s = 0; s < 3; s++) {
                planes[k++] = facetAt(a, down[s], true, r, y);
                r -= DROP[s] / tan(radians(down[s]));
                y -= DROP[s];
            }
        }
        planes[k++] = vec4(0.0, -1.0, 0.0, 0.72);
    }
    facetCount = k;
}

// Where a ray (in stone space) enters the stone: its distance and the
// entry facet's outward normal. False for a miss.
bool enterStone(Ray r, out float t, out vec3 n) {
    float near = -1e9;
    float far = 1e9;
    n = vec3(0.0, 1.0, 0.0);
    for (int i = 0; i < MAX_FACETS; i++) {
        if (i >= facetCount) {
            break;
        }
        vec4 f = planes[i];
        float dn = dot(f.xyz, r.dir);
        float dist = f.w - dot(f.xyz, r.origin);
        if (abs(dn) < 1e-9) {
            if (dist < 0.0) {
                return false;
            }
            continue;
        }
        float ti = dist / dn;
        if (dn < 0.0) {
            if (ti > near) {
                near = ti;
                n = f.xyz;
            }
        } else {
            far = min(far, ti);
        }
    }
    t = near;
    return near < far && near > 0.0;
}

// From `p` inside the stone along `d`: the distance to where it leaves,
// and that facet's outward normal.
float exitStone(vec3 p, vec3 d, out vec3 n) {
    float far = 1e9;
    n = vec3(0.0, 1.0, 0.0);
    for (int i = 0; i < MAX_FACETS; i++) {
        if (i >= facetCount) {
            break;
        }
        vec4 f = planes[i];
        float dn = dot(f.xyz, d);
        if (dn > 1e-9) {
            float ti = (f.w - dot(f.xyz, p)) / dn;
            if (ti < far) {
                far = ti;
                n = f.xyz;
            }
        }
    }
    return max(far, 0.0);
}

// Light through the stone along one path, for one index of refraction:
// the front reflection, then every exit after an internal bounce, each
// weighted by what is left (as in Glass' Ray-Traced Glass), with
// absorption `sigma` per unit of distance. Directions are in stone space;
// the studio is looked up in world space. `leaked` returns the share of the
// light that left through the pavilion, downwards, instead of back up
// towards the viewer (before absorption).
vec3 traceStone(Ray r, float t, vec3 n, float eta, vec3 sigma, int bounces, out float leaked) {
    vec3 p = r.origin + r.dir * t;
    float F = fresnel(clamp(-dot(r.dir, n), 0.0, 1.0), 1.0 / eta);
    vec3 col = F * studio(toWorld(reflect(r.dir, n)));
    vec3 through = vec3(1.0 - F);
    vec3 dir = refract(r.dir, n, 1.0 / eta);
    vec3 pos = p - n * EPS;
    float energy = 1.0 - F;
    leaked = 0.0;
    for (int i = 0; i < 24; i++) {
        if (i >= bounces) {
            break;
        }
        vec3 outward;
        float d = exitStone(pos, dir, outward);
        vec3 q = pos + dir * d;
        through *= exp(-sigma * d);
        float Fi = fresnel(clamp(dot(dir, outward), 0.0, 1.0), eta);
        if (Fi < 1.0) {
            vec3 leaving = refract(dir, -outward, eta);
            col += through * (1.0 - Fi) * studio(toWorld(leaving));
            if (leaving.y < 0.0) {
                leaked += energy * (1.0 - Fi);
            }
        }
        through *= Fi;
        energy *= Fi;
        dir = reflect(dir, outward);
        pos = q - outward * EPS;
    }
    return col;
}
