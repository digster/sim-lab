// A disc on a table, under a few lamps. Its track is a spiral so fine that
// across the disc it is a grating whose grooves run round the middle.

const float OUTER = 6.0;   // cm
const vec3 LAMPS[5] = vec3[5](vec3(-9.0, 14.0, -12.0), vec3(11.0, 12.0, -9.0), vec3(1.0, 17.0, 10.0), vec3(-15.0, 9.0, 6.0), vec3(15.0, 10.0, 8.0));

float pitch() {
    return kind == 0 ? 1600.0 : kind == 1 ? 740.0 : kind == 2 ? 320.0 : spacing;
}
/** The room, as a mirror sees it: dark, a pale ceiling, a long window. */
vec3 room(vec3 d) {
    vec3 c = mix(vec3(0.012, 0.013, 0.017), vec3(0.05, 0.055, 0.07), smoothstep(-0.1, 0.9, d.y));
    vec2 w = d.y > 0.05 ? d.xz / d.y : vec2(99.0);
    float pane = smoothstep(0.62, 0.58, abs(w.x + 0.2)) * smoothstep(0.32, 0.28, abs(w.y + 1.7)) * smoothstep(0.015, 0.03, abs(w.x + 0.2));
    return c + 0.9 * vec3(0.8, 0.9, 1.0) * pane;
}
/** The window's light, spread by the grooves: for each wavelength and order, which way it must have come. */
vec3 spreadRoom(vec3 v, vec3 n, vec3 t, float d) {
    vec3 g = normalize(cross(n, t));
    float vt = dot(v, t);
    float vg = dot(v, g);
    vec3 c = vec3(0.0);
    for (int i = 0; i < 20; i++) {
        float wave = 392.0 + 16.0 * float(i);
        vec3 k = colourOf(wave) * lampAt(source, wave) / 20.0;
        for (int m = -3; m <= 3; m++) {
            if (m == 0) continue;
            float lg = float(m) * wave / d - vg;
            float up = 1.0 - vt * vt - lg * lg;
            if (up <= 0.0) continue;
            vec3 l = -vt * t + lg * g + sqrt(up) * n;
            c += k * room(l) * strength(abs(m));
        }
    }
    return max(c, 0.0) * 1.8;
}
void main() {
    Ray ray = cameraRay(fragCoord);
    vec3 colour = room(ray.dir) * 0.35;
    float a = -ray.from.y / ray.dir.y;
    if (ray.dir.y < 0.0 && a > 0.0) {
        // The table: dark lacquer with the disc's shadow and a little of the lamps.
        vec3 p = ray.from + a * ray.dir;
        vec3 r = reflect(ray.dir, vec3(0.0, 1.0, 0.0));
        float grainy = smoothNoise(vec2(p.x * 0.6, p.z * 9.0)) * 0.6 + 0.4 * smoothNoise(vec2(p.x * 1.4, p.z * 31.0));
        vec3 wood = vec3(0.045, 0.03, 0.022) * (0.5 + grainy);
        float bright = 0.0;
        for (int i = 0; i < lamps; i++) {
            vec3 l = LAMPS[i] - p;
            bright += max(normalize(l).y, 0.0) * 260.0 / dot(l, l);
        }
        float shade = smoothstep(OUTER - 0.3, OUTER + 1.6, length(p.xz - vec2(0.1, 0.1)));
        colour = wood * (0.15 + bright * lampColour(source) * 0.8) * mix(0.35, 1.0, shade);
        float f = 0.04 + 0.96 * pow(1.0 - r.y, 5.0);
        colour += f * room(r);
        colour *= exp(-0.0009 * dot(p.xz, p.xz));
    }
    // The disc: 1.2 mm of clear plastic over a mirror that carries the track.
    const float TOP = 0.32;
    a = (TOP - ray.from.y) / ray.dir.y;
    vec3 p = ray.from + a * ray.dir;
    float radius = length(p.xz);
    if (a > 0.0 && radius < OUTER && radius > 0.75) {
        vec3 n = vec3(0.0, 1.0, 0.0);
        vec3 v = -ray.dir;
        vec3 out_ = vec3(p.x, 0.0, p.z) / radius;
        // Pressed discs wobble a little.
        n = normalize(n + 0.006 * out_ * sin(3.0 * radius + 2.0 * atan(p.z, p.x)));
        vec3 t = vec3(-out_.z, 0.0, out_.x);
        vec3 r = reflect(ray.dir, n);
        vec3 glint = vec3(0.0);
        vec3 rainbow = vec3(0.0);
        for (int i = 0; i < lamps; i++) {
            vec3 l = LAMPS[i] - p;
            float far = length(l);
            l /= far;
            float falls = 230.0 / (far * far);
            glint += lampColour(source) * falls * (30.0 * pow(max(dot(r, l), 0.0), 9000.0) + 1.2 * pow(max(dot(r, l), 0.0), 300.0));
            rainbow += falls * grating(l, v, n, t, pitch(), 0.012 + 0.10 * wear, source);
        }
        float fresnel = 0.04 + 0.96 * pow(1.0 - dot(v, n), 5.0);
        // The data runs from 2.3 to 5.8 cm; within it a mirror, a stacking ring, clear plastic.
        float data = smoothstep(2.30, 2.33, radius) * smoothstep(5.84, 5.80, radius);
        float metal = smoothstep(1.95, 1.98, radius) * smoothstep(5.88, 5.85, radius);
        vec3 mirror = room(r) * vec3(0.95, 0.94, 0.92) + glint;
        vec3 plastic = colour * 0.75 + fresnel * (room(r) + glint) + vec3(0.012);
        vec3 disc = mirror * mix(1.0, 0.45, data);
        disc += data * (1.6 * rainbow + spreadRoom(v, n, t, pitch()));
        // Scratches and dust scatter a little white.
        disc += 0.004 + 0.02 * wear * smoothNoise(p.xz * 40.0) * smoothNoise(p.xz * vec2(3.0, 60.0));
        colour = mix(plastic, disc + fresnel * 0.5 * room(r), metal);
        float ring = smoothstep(0.05, 0.0, abs(radius - 1.62));
        colour += ring * (0.02 + 0.25 * fresnel) * vec3(0.8, 0.9, 1.0);
        float rim = smoothstep(OUTER - 0.06, OUTER, radius) + smoothstep(0.81, 0.75, radius);
        colour = mix(colour, vec3(0.25, 0.27, 0.3) * (0.3 + fresnel), rim * 0.7);
    }
    fragColor = vec4(finish(colour * brightness), 1.0);
}
