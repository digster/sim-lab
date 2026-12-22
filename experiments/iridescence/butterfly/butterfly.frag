// A morpho butterfly, flapping. Two pairs of wings hinged at a body; on each
// wing the blue of a layered scale, taken from the table, where the wing has
// blue scales, and plain brown and white pigment where it has not.

const vec3 SUN = normalize(vec3(0.35, 0.9, 0.42));

/** Distance to the outline of a fore wing (above 0 outside), in a wing's own place: x away from the body, y towards the head. */
float forewing(vec2 p) {
    // Round the hinge as a curve of angle: long towards the tip, hollow behind it.
    float a = atan(p.y - 0.12, p.x);
    float r = length(p - vec2(0.0, 0.12));
    float tip = 0.80;
    float reach = 2.55 * exp(-pow((a - tip) / 0.36, 2.0)) + 1.95 * exp(-pow((a - 0.22) / 0.52, 2.0)) * (1.0 - 0.10 * exp(-pow((a - 0.42) / 0.14, 2.0)));
    reach *= smoothstep(1.32, 1.02, a) * smoothstep(-0.62, -0.18, a);
    return r - max(reach, 0.05) - 0.012 * sin(a * 46.0) * smoothstep(1.0, 2.0, r);
}
float hindwing(vec2 p) {
    float a = atan(p.y + 0.12, p.x);
    float r = length(p - vec2(0.0, -0.12));
    float reach = 1.78 * exp(-pow((a + 0.62) / 0.62, 2.0)) + 0.52 * exp(-pow((a + 1.25) / 0.25, 2.0));
    reach *= smoothstep(0.42, 0.10, a) * smoothstep(-1.72, -1.42, a);
    return r - max(reach, 0.05) - 0.022 * abs(sin(a * 11.0)) * smoothstep(0.9, 1.6, r);
}
/** Veins: from the hinge outwards like the ribs of a fan. */
float veins(vec2 p, bool fore) {
    vec2 q = p - vec2(0.0, fore ? 0.12 : -0.12);
    float a = atan(q.y, q.x);
    float r = length(q);
    float w = 0.0;
    float first = fore ? -0.35 : -1.55;
    float step_ = fore ? 0.21 : 0.25;
    for (int i = 0; i < 7; i++) {
        float at = first + step_ * float(i) + 0.05 * sin(1.7 * r + float(i));
        float from = i % 3 == 1 ? 0.75 : 0.15;
        w = max(w, smoothstep(0.022, 0.006, abs(a - at) * r) * smoothstep(from, from + 0.1, r));
    }
    return w;
}
struct Skin {
    vec3 paint;
    float blue;
    float cover;
};
Skin upper(vec2 p, bool fore) {
    float d = fore ? forewing(p) : hindwing(p);
    float margin = fore ? smoothstep(-0.46, -0.24, d + 0.05 * smoothNoise(p * 7.0) - 0.16 * smoothstep(1.6, 2.4, length(p))) : smoothstep(-0.34, -0.18, d + 0.06 * smoothNoise(p * 6.0));
    Skin s;
    s.cover = -d;
    s.paint = vec3(0.012, 0.010, 0.012);
    // White spots along the margin.
    vec2 q = p - vec2(0.0, fore ? 0.12 : -0.12);
    float a = atan(q.y, q.x);
    float cell = fore ? 0.115 : 0.17;
    float k = (fract(a / cell) - 0.5) * cell * length(q);
    float spot = smoothstep(0.045, 0.030, length(vec2(k, d + 0.12)));
    s.paint = mix(s.paint, vec3(0.75, 0.74, 0.70), spot * margin);
    s.blue = 1.0 - margin;
    // The front edge is dark, and near the body lie dusky hairs.
    s.blue *= smoothstep(0.10, 0.34, length(p));
    return s;
}
vec3 lower(vec2 p, bool fore) {
    float d = fore ? forewing(p) : hindwing(p);
    vec3 c = mix(vec3(0.13, 0.085, 0.05), vec3(0.075, 0.05, 0.032), smoothNoise(p * 5.0));
    c = mix(c, vec3(0.32, 0.27, 0.19), 0.7 * smoothstep(0.05, 0.02, abs(d + 0.17)));
    for (int i = 0; i < 4; i++) {
        vec2 m = fore ? (i == 0 ? vec2(1.25, 1.15) : i == 1 ? vec2(1.35, 0.72) : i == 2 ? vec2(1.30, 0.38) : vec2(9.0)) : (i == 0 ? vec2(1.05, -0.40) : i == 1 ? vec2(0.95, -0.82) : i == 2 ? vec2(0.62, -1.15) : vec2(9.0));
        float r = length(p - m);
        c = mix(c, vec3(0.55, 0.42, 0.18), smoothstep(0.17, 0.155, r));
        c = mix(c, vec3(0.02, 0.016, 0.02), smoothstep(0.135, 0.12, r));
        c = mix(c, vec3(0.75, 0.78, 0.8), smoothstep(0.035, 0.022, r));
    }
    return c;
}
vec3 garden(vec3 d) {
    // Leaves far out of focus.
    vec3 c = mix(vec3(0.035, 0.07, 0.03), vec3(0.20, 0.30, 0.16), smoothstep(-0.7, 0.8, d.y));
    vec2 q = d.xz / (1.2 + abs(d.y)) * 5.0;
    float a = smoothNoise(q * 1.1 + 3.0);
    float b = smoothNoise(q * 2.3 + 9.0);
    return c * (0.45 + 0.8 * a + 0.35 * b);
}
/** Light from all round, as the table wants it: by how it meets the shelves half way. */
vec3 shelvesShine(vec3 l, vec3 v, vec3 n, vec3 ridge) {
    vec3 h = normalize(l + v);
    // The ridges are narrow and uneven, and spread the light widely across themselves, but hardly along.
    float along = dot(h, ridge);
    float across = dot(h, normalize(cross(n, ridge)));
    float lobe_ = exp(-0.5 * (along * along / 0.030 + across * across / 0.32));
    vec3 c = shown(textureLod(table_, vec2(abs(dot(l, h)), 0.5), 0.0).rgb);
    return c * lobe_;
}
void main() {
    Ray ray = cameraRay(fragCoord);
    vec3 colour = garden(ray.dir);
    float near = 1e9;
    float beat = flapping > 0.0 ? 0.5 + 0.5 * sin(iTime * 5.0 * flapping + 0.35 * sin(iTime * 2.0)) : 0.62;
    float lift = mix(-0.12, 1.12, 1.0 - beat);
    if (flapping <= 0.0) lift = open;
    // It bobs with every beat.
    vec3 middle = vec3(0.0, 0.10 * (beat - 0.5), 0.0);
    float px = 1.2 / iResolution.y;
    for (int side = -1; side <= 1; side += 2) {
        for (int pair = 0; pair < 2; pair++) {
            bool fore = pair == 0;
            float a = lift * (fore ? 1.0 : 0.88) + (fore ? 0.0 : -0.03);
            // A wing's own directions: out from the body, towards the head (-z), and up from its upper side.
            vec3 X = vec3(float(side) * cos(a), sin(a), 0.0);
            vec3 Y = vec3(0.0, 0.0, -1.0);
            vec3 N = vec3(-float(side) * sin(a), cos(a), 0.0);
            vec3 o = middle + vec3(float(side) * 0.07, fore ? 0.02 : 0.0, 0.0);
            float down = dot(ray.dir, N);
            float t = dot(o - ray.from, N) / down;
            if (t <= 0.0 || t >= near) continue;
            vec3 hit = ray.from + t * ray.dir - o;
            vec2 p = vec2(dot(hit, X), dot(hit, Y));
            if (p.x < 0.0 || length(p) > 3.2) continue;
            Skin s = upper(p, fore);
            if (s.cover < 0.0) continue;
            near = t;
            // Scales lie like tiles in rows, each a little its own way.
            vec2 tile = p * vec2(26.0, 34.0);
            tile.x += 0.5 * mod(floor(tile.y), 2.0);
            ivec2 id = ivec2(floor(tile));
            vec2 f = fract(tile) - 0.5;
            vec2 lean = vec2(chance(id) - 0.5, chance(id + 900) - 0.5);
            float detail = smoothstep(0.022, 0.006, t * px * 2.0);
            // The wing itself is slightly bent, more so at the end of a beat.
            float bent = 0.10 * p.x * cos(iTime * 5.0 * flapping) * step(0.01, flapping) + 0.05;
            bool above = down < 0.0;
            vec3 n = normalize(N + X * (bent * 0.5 + 0.10 * lean.x) + Y * (0.05 * sin(p.x * 2.0) + 0.10 * lean.y));
            if (!above) n = -n;
            vec3 v = -ray.dir;
            float vein = veins(p, fore);
            vec3 c;
            float sun = max(dot(n, SUN), 0.0);
            vec3 sky = vec3(0.55, 0.70, 0.95);
            if (above) {
                vec3 ridge = normalize(X * cos(fore ? 0.5 : -0.7) + Y * sin(fore ? 0.5 : -0.7));
                vec3 paint = s.paint * (0.25 + 1.3 * sun);
                vec3 shine = 3.4 * sun * shelvesShine(SUN, v, n, ridge);
                // Sky: a few directions stand for all of it.
                for (int k = 0; k < 5; k++) {
                    float w = 1.2566 * float(k) + 0.4;
                    vec3 l = normalize(vec3(0.8 * cos(w), 0.75, 0.8 * sin(w)));
                    shine += 0.42 * sky * max(dot(n, l), 0.0) * shelvesShine(l, v, n, ridge);
                }
                float tileEdge = mix(1.0, smoothstep(0.5, 0.36, abs(f.x)) * smoothstep(-0.5, -0.32, f.y), 0.5 * detail);
                // Under the shelves lies black melanin: it drinks what they let through, and keeps the blue pure.
                c = paint + s.blue * tileEdge * shine;
                c *= 1.0 - 0.75 * vein;
                c += 0.010 * vein;
            } else {
                c = lower(p, fore) * (0.35 * sky + 0.9 * sun + 0.12 * max(-dot(n, SUN), 0.0));
                c *= 1.0 - 0.5 * vein;
            }
            float glaze = pow(1.0 - abs(dot(v, n)), 4.0) * 0.05;
            c += glaze * sky;
            // The outline smoothed over about a pixel.
            colour = mix(colour, c, smoothstep(0.0, 1.5 * t * px, s.cover));
        }
    }
    // The body: head, thorax and abdomen as ellipsoids, dark and furry; two feelers.
    for (int i = 0; i < 3; i++) {
        vec3 m = middle + (i == 0 ? vec3(0.0, 0.03, -0.62) : i == 1 ? vec3(0.0, 0.04, -0.18) : vec3(0.0, -0.02, 0.62));
        vec3 e = i == 0 ? vec3(0.12, 0.11, 0.12) : i == 1 ? vec3(0.17, 0.17, 0.38) : vec3(0.105, 0.105, 0.58);
        vec3 o = (ray.from - m) / e;
        vec3 d = ray.dir / e;
        float A = dot(d, d), B = dot(o, d), C = dot(o, o) - 1.0;
        float D = B * B - A * C;
        if (D < 0.0) continue;
        float t = (-B - sqrt(D)) / A;
        if (t < 0.0 || t > near) continue;
        near = t;
        vec3 p = ray.from + t * ray.dir - m;
        vec3 n = normalize(p / (e * e));
        float fur = smoothNoise(vec2(p.z * 60.0, atan(p.x, p.y) * 9.0)) - 0.5;
        colour = (vec3(0.035, 0.032, 0.036) + 0.02 * fur) * (0.3 + 1.5 * max(dot(n, SUN), 0.0)) + 0.03 * pow(1.0 - max(dot(n, -ray.dir), 0.0), 2.0);
        if (i == 2) colour *= 0.75 + 0.25 * sin(p.z * 32.0);
    }
    for (int side = -1; side <= 1; side += 2) {
        // Feelers: the nearest approach of the ray to a straight line, thicker at its end.
        vec3 a = middle + vec3(0.04 * float(side), 0.09, -0.70);
        vec3 u = normalize(vec3(0.42 * float(side), 0.42, -1.0));
        vec3 w = ray.from - a;
        float b = dot(ray.dir, u);
        float k = 1.0 - b * b;
        float along = clamp((dot(w, u) - dot(w, ray.dir) * b) / k, 0.0, 1.15);
        vec3 q = a + along * u;
        float t = dot(q - ray.from, ray.dir);
        float d = length(ray.from + t * ray.dir - q);
        float thick = 0.008 + 0.018 * smoothstep(1.02, 1.12, along);
        if (t < near) colour = mix(colour, vec3(0.02, 0.018, 0.018), smoothstep(thick + t * px, thick, d));
    }
    fragColor = vec4(finish(colour * brightness), 1.0);
}
