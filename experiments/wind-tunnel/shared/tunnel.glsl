// What every Wind Tunnel algorithm shares: the tunnel, the obstacles in it,
// and the ways of showing a flow. Every algorithm declares `shape` and
// `angle`.
//
// The tunnel is 2.5 units long and 1 high, flow from left to right; the
// simulations divide it into 400×160 cells. The obstacle sits at (0.7, 0.5):
//   - a cylinder of radius 0.1;
//   - an airfoil made by the Joukowski transform z = ζ + c²/ζ of a circle
//     through ζ = c, offset to give it thickness and camber (chord about
//     0.56), turned to `angle` degrees of attack;
//   - a flat plate: the same transform of a circle centred at 0, which maps
//     to the segment from −2c to 2c (given a sliver of thickness for the
//     simulations, which need cells to block).
// Because the transform maps the outside of the circle one to one onto the
// outside of the airfoil, a point is inside the airfoil exactly when
// neither of its two preimages lies outside the circle: an exact test the
// simulations use to place their walls, and the analytic flow uses to find
// its circle-plane point.

const vec2 TUNNEL = vec2(2.5, 1.0);
const ivec2 CELLS = ivec2(400, 160);
const vec2 OBSTACLE = vec2(0.7, 0.5);
const float CYLINDER = 0.1;
const float JC = 0.14; // Joukowski c: chord ≈ 4c
const float PI = 3.14159265;

const int SHAPE_CYLINDER = 0;
const int SHAPE_AIRFOIL = 1;
const int SHAPE_PLATE = 2;

// ---------------------------------------------------------------- complex

vec2 cmul(vec2 a, vec2 b) {
    return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
}

vec2 cdiv(vec2 a, vec2 b) {
    return vec2(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / dot(b, b);
}

vec2 csqrt(vec2 z) {
    float r = length(z);
    return vec2(sqrt(0.5 * (r + z.x)), sign(z.y + 1e-30) * sqrt(max(0.5 * (r - z.x), 0.0)));
}

vec2 cexp_i(float a) {
    return vec2(cos(a), sin(a));
}

// ---------------------------------------------------------------- obstacle

// The Joukowski circle: centre μ and radius R, chosen so the circle passes
// through ζ = c (the trailing edge's preimage).
vec2 circleCentre() {
    return shape == SHAPE_AIRFOIL ? JC * vec2(-0.1, 0.08) : vec2(0.0);
}

float circleRadius() {
    return shape == SHAPE_AIRFOIL ? length(vec2(JC, 0.0) - circleCentre()) : JC;
}

// A tunnel point in the obstacle's own frame: chord along x, turned so that
// a positive angle of attack raises the leading edge.
vec2 toLocal(vec2 p) {
    float a = radians(angle);
    vec2 d = p - OBSTACLE;
    return vec2(cos(a) * d.x - sin(a) * d.y, sin(a) * d.x + cos(a) * d.y);
}

// The preimage ζ of a local point z (of z = ζ + c²/ζ) that lies outside
// the circle, or (1e9, 1e9) if neither does (z is inside the airfoil).
vec2 preimage(vec2 z) {
    vec2 root = csqrt(cmul(z, z) - vec2(4.0 * JC * JC, 0.0));
    vec2 a = 0.5 * (z + root);
    vec2 b = 0.5 * (z - root);
    vec2 mu = circleCentre();
    float R = circleRadius();
    bool aOut = length(a - mu) >= R;
    bool bOut = length(b - mu) >= R;
    if (aOut && bOut) {
        return length(a - mu) > length(b - mu) ? a : b;
    }
    if (aOut) {
        return a;
    }
    if (bOut) {
        return b;
    }
    return vec2(1e9);
}

// Whether a tunnel point is inside the obstacle.
bool solid(vec2 p) {
    vec2 z = toLocal(p);
    if (shape == SHAPE_CYLINDER) {
        return length(p - OBSTACLE) < CYLINDER;
    }
    if (shape == SHAPE_PLATE) {
        return abs(z.y) < 0.006 && abs(z.x) < 2.0 * JC;
    }
    return preimage(z).x > 1e8;
}

// ---------------------------------------------------------------- display

// The tunnel fitted into the pane: tunnel coordinates of a pixel, and
// whether it is inside the tunnel.
vec2 tunnelAt(vec2 pixel, out bool inside) {
    float scale = min(iResolution.x / TUNNEL.x, iResolution.y / TUNNEL.y);
    vec2 p = (pixel - 0.5 * iResolution.xy) / scale + 0.5 * TUNNEL;
    inside = p.x >= 0.0 && p.y >= 0.0 && p.x <= TUNNEL.x && p.y <= TUNNEL.y;
    return p;
}

// Colour maps: a perceptually even ramp for magnitudes (dark blue through
// teal and yellow, after viridis), and blue-white-red for signed values.
vec3 ramp(float t) {
    t = clamp(t, 0.0, 1.0);
    vec3 a = vec3(0.27, 0.0, 0.33);
    vec3 b = vec3(0.13, 0.57, 0.55);
    vec3 c = vec3(0.99, 0.91, 0.14);
    return t < 0.5 ? mix(a, b, t * 2.0) : mix(b, c, t * 2.0 - 1.0);
}

vec3 diverging(float t) {
    t = clamp(t, -1.0, 1.0);
    return t < 0.0 ? mix(vec3(0.95), vec3(0.15, 0.35, 0.85), -t) : mix(vec3(0.95), vec3(0.85, 0.2, 0.15), t);
}

const vec3 OBSTACLE_COLOR = vec3(0.32, 0.33, 0.36);
const vec3 BACKGROUND = vec3(0.04, 0.045, 0.06);

// ---------------------------------------------------------------- walls

// Walls painted with the pointer live in the buffer `walls`, which is half
// the pane's resolution: a buffer pass only knows the pointer in its own
// texels, so to place it in the tunnel it needs the pane's shape, which a
// pane-scaled buffer has. A tunnel point's texel in such a buffer:
ivec2 wallTexel(vec2 p, ivec2 size) {
    vec2 res = vec2(size);
    float scale = min(res.x / TUNNEL.x, res.y / TUNNEL.y);
    return ivec2((p - 0.5 * TUNNEL) * scale + 0.5 * res);
}

// A simulation cell's centre in tunnel units.
vec2 cellCentre(ivec2 c) {
    return (vec2(c) + 0.5) / float(CELLS.y);
}
