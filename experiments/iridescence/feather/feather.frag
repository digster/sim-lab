// The eye of a peacock's tail feather. From the shaft barbs branch off, and
// from every barb two rows of barbules, twisted so that their flat sides face
// you. They are black. The colour is in how the melanin in them is stacked.

const vec3 SUN = normalize(vec3(-0.35, 0.55, 0.75));

/** How far out a place is from the middle of the eye: 1 at the edge of the coloured part. The heart is notched below. */
float ringAt(vec2 p) {
    vec2 q = p / vec2(1.0, 1.16);
    float a = atan(q.x, q.y);
    return length(q) * (1.0 + 0.05 * cos(a) + 0.03 * cos(2.0 * a));
}
float heart(vec2 p) {
    vec2 q = p - vec2(0.0, -0.10);
    float notch = 0.20 * exp(-pow(q.x / 0.13, 2.0)) * smoothstep(0.1, -0.2, q.y);
    return length(q / vec2(0.44, 0.40)) + notch * 2.4;
}
/** The light of one zone off a barbule: from the table, for lamp and sky. `side`: across the barbule, -1 to 1. */
vec3 shine(int zone, vec3 v, vec3 n, vec3 along) {
    vec3 sum = vec3(0.0);
    for (int k = 0; k < 6; k++) {
        float w = 1.2566 * float(k);
        vec3 l = k == 0 ? SUN : normalize(vec3(0.85 * cos(w), 0.85 * sin(w) + 0.25, 0.8));
        vec3 h = normalize(l + v);
        // A barbule is a narrow, slightly hollow blade: it spreads light across itself more than along.
        float a = dot(h, along);
        float b = dot(h, normalize(cross(n, along)));
        float spread_ = exp(-0.5 * (a * a / 0.035 + b * b / 0.13));
        vec3 c = shown(textureLod(table_, vec2(abs(dot(l, h)), (float(zone) + 0.5) / 4.0), 0.0).rgb);
        sum += c * spread_ * max(dot(n, l), 0.0) * (k == 0 ? 2.6 : 0.42);
    }
    return sum;
}
void main() {
    Ray ray = cameraRay(fragCoord);
    vec3 colour = mix(vec3(0.030, 0.032, 0.036), vec3(0.075, 0.075, 0.08), smoothstep(1.1, 0.0, length(fragCoord / iResolution.xy - vec2(0.5, 0.55))));
    // The feather lies in the plane z = 0, and sways a little in the air.
    float sway_ = wind * 0.16 * sin(iTime * 0.8);
    float nod = wind * 0.10 * sin(iTime * 0.57 + 1.0);
    vec3 X = normalize(vec3(cos(sway_), 0.0, sin(sway_)));
    vec3 Y = normalize(vec3(sin(sway_) * sin(nod), cos(nod), -cos(sway_) * sin(nod)));
    vec3 N = cross(X, Y);
    float t = -dot(ray.from, N) / dot(ray.dir, N);
    if (t > 0.0) {
        vec3 hit = ray.from + t * ray.dir;
        vec2 p = vec2(dot(hit, X), dot(hit, Y));
        float px = 1.2 * t / iResolution.y;
        p.x += wind * 0.03 * sin(iTime * 1.3 + p.y * 1.7) * p.y;
        vec3 v = -ray.dir;
        float s = p.x < 0.0 ? -1.0 : 1.0;
        float x = abs(p.x);
        // A barb leaves the shaft at `root` and bends upwards: y = root + 0.62 x + 0.34 x^2, flatter near the tip.
        float lean = mix(0.62, 1.5, smoothstep(0.2, 1.45, p.y));
        float curl = 0.30 * x * x;
        float root = p.y - lean * x - curl;
        float loose = smoothstep(1.02, 1.30, ringAt(p)) + smoothstep(-1.1, -1.9, p.y);
        // Loose barbs lie further apart, and wave a little by themselves.
        float barbs = 34.0;
        float n_ = root * barbs + 0.35 * loose * (smoothNoise(vec2(x * 5.0, root * barbs * 0.7 + 40.0 * s)) - 0.5) * 3.0;
        float id = floor(n_);
        float f = fract(n_) - 0.5;
        float seed = chance(ivec2(int(id), int(s) + 7));
        // Where the barb ends: at the edge of the eye, or beyond it, in tatters.
        float r = ringAt(p);
        float longest = 1.30 + 0.24 * seed;
        float body = smoothstep(longest, longest - 0.05, r + 0.25 * smoothstep(-0.9, -2.2, p.y) * x);
        body *= smoothstep(-3.6, -2.9, p.y);
        // Barbules: fine blades on both sides of the barb, slanting outwards.
        vec2 ahead = normalize(vec2(s, lean + 0.6 * x * 1.0));
        float distance_ = f / barbs / sqrt(1.0 + lean * lean);
        float where = dot(vec2(x * s, p.y), ahead);
        float b_ = (where - abs(distance_) * 1.1) * 130.0;
        float g = fract(b_) - 0.5;
        int blade = int(floor(b_));
        float jitter = chance(ivec2(blade, int(id) * 3 + (f > 0.0 ? 1 : 0)));
        // How wide a barb with its barbules is: full in the eye, thinner outside.
        float half_ = mix(0.5, 0.20 + 0.12 * jitter, clamp(loose, 0.0, 1.0));
        float across = abs(f) / half_;
        float fine = clamp(0.012 / px - 0.35, 0.0, 1.0);
        float cover = body * smoothstep(1.02, 0.94, across) * mix(1.0, smoothstep(0.5, 0.34, abs(g)), 0.75 * fine * (0.4 + 0.6 * clamp(loose, 0.0, 1.0)));
        vec3 way = normalize(ahead.x * X + ahead.y * Y);
        vec3 side = normalize(-ahead.y * X + ahead.x * Y) * (f > 0.0 ? 1.0 : -1.0);
        vec3 blade_ = normalize(way + 0.9 * side);
        // Hollowed: the blade's face turns from one edge to the other.
        vec3 n = normalize(N + 0.30 * g * way * fine + 0.18 * side * (across - 0.3) + 0.14 * (jitter - 0.5) * way + 0.08 * (seed - 0.5) * X);
        if (dot(n, v) < 0.0) n = -n;
        // Which zone: the dark heart, the blue round it, the bronze, a thin violet-green ring, the green outside.
        float h = heart(p);
        float e = 0.045;
        vec3 c = shine(3, v, n, blade_);
        float ring = smoothstep(0.98 + e, 0.98 - e, r);
        c = mix(c, 0.75 * shine(3, v, n, blade_) + 0.6 * shine(1, v, n, blade_), smoothstep(1.10, 1.0, r) * (1.0 - ring) * 0.6);
        c = mix(c, 0.55 * shine(2, v, n, blade_), ring);
        c = mix(c, shine(1, v, n, blade_), smoothstep(1.62 + 0.06, 1.62 - 0.06, h));
        c = mix(c, 0.8 * shine(0, v, n, blade_), smoothstep(1.0 + 0.05, 1.0 - 0.05, h));
        // Melanin under it all, and a dull gleam of the skin.
        c += vec3(0.010, 0.008, 0.007) + 0.05 * pow(max(dot(normalize(SUN + v), n), 0.0), 20.0);
        // Barbs themselves: pale stems, seen where the barbules leave them bare.
        float stem = smoothstep(0.10 + px * barbs, 0.05, abs(f)) * body;
        c = mix(c, vec3(0.10, 0.08, 0.05) * (0.4 + max(dot(n, SUN), 0.0)), stem * (0.25 + 0.55 * clamp(loose, 0.0, 1.0)));
        cover = max(cover, stem * 0.9);
        c *= mix(1.0, 0.55 + 0.45 * smoothstep(1.0, 0.5, across), 0.8);
        colour = mix(colour, c, clamp(cover, 0.0, 1.0));
        // The shaft: a pale quill, thinner upwards, ending in the heart.
        float thick = mix(0.028, 0.006, smoothstep(-3.0, 0.1, p.y));
        float quill = smoothstep(thick + px, thick - px, x) * smoothstep(0.25, 0.1, p.y);
        float roundness = sqrt(max(1.0 - pow(x / thick, 2.0), 0.0));
        colour = mix(colour, vec3(0.42, 0.34, 0.22) * (0.25 + 0.75 * roundness) * mix(1.0, 0.25, smoothstep(-1.0, 0.0, p.y)), quill);
    }
    fragColor = vec4(finish(colour * brightness), 1.0);
}
