// A card of holographic foil: thousands of tiny patches of grating, each with
// its own direction and pitch. Where a patch happens to send a lamp's light to
// you, it flashes, in the colour its lean allows; tilt it, and others do.

const vec2 CARD = vec2(3.15, 4.4);  // half its width and height, cm
const vec3 LAMPS[4] = vec3[4](vec3(-14.0, 22.0, 26.0), vec3(18.0, 16.0, 24.0), vec3(3.0, -18.0, 30.0), vec3(-22.0, -4.0, 20.0));

mat2 turn(float a) {
    return mat2(cos(a), sin(a), -sin(a), cos(a));
}
float star(vec2 p, float r, float points, float inner) {
    float s = PI / points;
    float a = abs(mod(atan(p.x, p.y) + s, 2.0 * s) - s);
    vec2 q = length(p) * vec2(sin(a), cos(a));
    vec2 tip = vec2(0.0, r);
    vec2 dent = inner * r * vec2(sin(s), cos(s));
    vec2 e = dent - tip;
    float side = (q.x - tip.x) * e.y - (q.y - tip.y) * e.x;
    return side / length(e);
}
/** The grating at a place of the card: which way its grooves run (an angle), their distance (nm), and how bright it is. */
vec3 patchAt(vec2 p, out float edge) {
    edge = 1.0;
    if (design == 0) {
        // Little squares, every one its own way.
        vec2 q = p / grain;
        ivec2 i = ivec2(floor(q));
        vec2 f = abs(fract(q) - 0.5);
        edge = smoothstep(0.5, 0.42, max(f.x, f.y));
        return vec3(chance(i) * PI, 900.0 + 700.0 * chance(i + 77), 1.0);
    }
    if (design == 1) {
        // Rosettes: rings of grooves round many middles, as on a disc.
        vec2 q = p / (grain * 5.0);
        q.x += 0.5 * mod(floor(q.y), 2.0);
        vec2 f = fract(q) - 0.5;
        edge = smoothstep(0.5, 0.47, length(f));
        return vec3(atan(f.y, f.x) + PI * 0.5, 1150.0, 0.35 + 0.65 * edge);
    }
    if (design == 2) {
        // Cracked ice: cells round chance points (Worley), each flat and its own way.
        vec2 q = p / (grain * 3.0);
        ivec2 i = ivec2(floor(q));
        float best = 9.0;
        float next = 9.0;
        ivec2 id = i;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            ivec2 c = i + ivec2(x, y);
            float d = distance(q, vec2(c) + vec2(chance(c), chance(c + 500)));
            if (d < best) {
                next = best;
                best = d;
                id = c;
            } else next = min(next, d);
        }
        edge = smoothstep(0.0, 0.05, next - best);
        return vec3(chance(id + 31) * PI, 850.0 + 650.0 * chance(id + 93), 1.0);
    }
    // A picture that moves (a kinegram): each strip of dots belongs to one of twelve pictures of a turning star, and all
    // the dots of one picture have their grooves the same way. A lamp lights one direction at a time.
    // Only one dot in twelve shines, so each is made that much brighter than foil could be.
    const float FRAMES = 12.0;
    ivec2 i = ivec2(floor(p / (grain * 0.12)));
    float k = float((i.x + 5 * i.y + 6000) % 12);
    float a = k / FRAMES;
    vec2 q = turn(a * 2.0 * PI / 5.0) * (p - vec2(0.0, 0.5));
    float inside = smoothstep(-0.03, 0.03, star(q, 1.9, 5.0, 0.42));
    float ring = smoothstep(0.03, -0.03, abs(length(p - vec2(0.0, 0.5)) - 2.35 - 0.25 * sin(a * 2.0 * PI)) - 0.10);
    float wave = smoothstep(0.03, -0.03, abs(p.y + 3.2 - 0.32 * sin(2.6 * p.x + a * 2.0 * PI)) - 0.10);
    float lit = max(inside, max(ring, wave));
    return vec3(a * PI, 1000.0 + 250.0 * ring - 150.0 * wave, 0.1 + 5.0 * lit);
}
vec3 room(vec3 d) {
    float top = smoothstep(-0.4, 1.0, d.y);
    return mix(vec3(0.02, 0.022, 0.03), vec3(0.16, 0.17, 0.2), top * top) + 0.35 * smoothstep(0.90, 0.97, dot(d, normalize(vec3(-0.6, 0.75, 0.5))));
}
void main() {
    Ray ray = cameraRay(fragCoord);
    vec3 colour = mix(vec3(0.015, 0.016, 0.022), vec3(0.035, 0.037, 0.05), fragCoord.y / iResolution.y);
    // The card sways, as if held in the hand.
    float a = sway * 0.42 * sin(iTime * 0.9);
    float b = sway * 0.30 * sin(iTime * 0.63 + 1.0);
    vec3 X = vec3(cos(a), 0.0, -sin(a));
    vec3 Y = vec3(sin(a) * sin(b), cos(b), cos(a) * sin(b));
    vec3 N = cross(X, Y);
    float t = -dot(ray.from, N) / dot(ray.dir, N);
    vec3 hit = ray.from + t * ray.dir;
    vec2 p = vec2(dot(hit, X), dot(hit, Y));
    vec2 q = abs(p) - CARD + 0.35;
    float outside = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.35;
    float px = 1.5 * t / iResolution.y;
    if (t > 0.0 && outside < px) {
        vec3 v = -ray.dir;
        if (dot(v, N) < 0.0) N = -N;
        // Foil is never quite flat: soft dents, and creases if it has been crumpled.
        float e = 0.02;
        vec2 dent = vec2(smoothNoise(p * 0.7 + vec2(e, 0.0)) - smoothNoise(p * 0.7 - vec2(e, 0.0)), smoothNoise(p * 0.7 + vec2(0.0, e)) - smoothNoise(p * 0.7 - vec2(0.0, e))) / (2.0 * e);
        vec2 crease = vec2(0.0);
        for (int i = 0; i < 7; i++) {
            // Straight folds, each tilting all on one side of it.
            float w = 6.2832 * chance(ivec2(i, 3));
            vec2 d = vec2(cos(w), sin(w));
            crease += d * (step(0.0, dot(p, d) - 3.0 * (chance(ivec2(i, 8)) - 0.5)) - 0.5) * (chance(ivec2(i, 5)) + 0.4);
        }
        vec3 n = normalize(N - (0.05 * dent.x + 0.10 * crumple * crease.x) * X - (0.05 * dent.y + 0.10 * crumple * crease.y) * Y);
        float edge;
        vec3 g = patchAt(p, edge);
        vec3 way = cos(g.x) * X + sin(g.x) * Y;
        way = normalize(way - n * dot(way, n));
        vec3 rainbow = vec3(0.0);
        vec3 glint = vec3(0.0);
        vec3 r = reflect(ray.dir, n);
        for (int i = 0; i < lamps; i++) {
            vec3 l = normalize(LAMPS[i] - hit);
            rainbow += grating(l, v, n, way, g.y * finer, softness, source);
            glint += lampColour(source) * (2.5 * pow(max(dot(r, l), 0.0), 900.0) + 0.12 * pow(max(dot(r, l), 0.0), 30.0));
        }
        float f = pow(1.0 - max(dot(v, n), 0.0), 5.0);
        vec3 silver = vec3(0.62, 0.63, 0.65);
        vec3 c = silver * room(r) * mix(0.7, 1.0, edge) + glint * 0.6 + 1.5 * rainbow * g.z * edge + f * room(r);
        // A white border, as cards have.
        float border = smoothstep(-0.28, -0.26, outside);
        c = mix(c, vec3(0.5) * (0.35 + 0.65 * max(dot(n, normalize(vec3(-0.4, 0.7, 0.8))), 0.0)) + 0.1 * glint, border);
        colour = mix(c, colour, smoothstep(-px, px, outside));
    }
    fragColor = vec4(finish(colour * brightness), 1.0);
}
