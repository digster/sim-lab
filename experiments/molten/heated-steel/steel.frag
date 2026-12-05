// Heated steel: a polished bar held in a torch at its right end.
//
// Heat flows along the bar and is lost from its surface, so its temperature
// falls off exponentially from the hot end (the steady state of a heated
// fin): T(x) = 20 °C + (hot − 20) · e^(−distance / falloff).
//
// Two things change its colour, at very different temperatures:
// - **Temper colours** (200–400 °C). Hot steel grows a thin film of oxide,
//   thicker the hotter it got. Light reflecting off the film's top and the
//   steel beneath interferes (thin-film interference, as in a soap bubble):
//   straw at about 220 °C, then bronze, purple and blue near 300 °C, which
//   smiths read to temper tools. Here the film's thickness grows by 0.45 nm
//   per degree above 190 °C. Above about 450 °C the oxide thickens into dull
//   grey scale.
// - **Glow** (from about 525 °C, the Draper point). The bar emits as a body
//   of emissivity 0.7 (oxidised steel) at its temperature: dull red, cherry,
//   orange, yellow, white.
// The floor is lit by the glowing part of the bar. Shared code (blackbody,
// thin film, workshop) in ../shared/heat.glsl.

const vec3 A = vec3(-2.2, 0.0, 0.0);
const vec3 B = vec3(2.2, 0.0, 0.0);
const float RADIUS = 0.26;
const float FLOOR = -0.7;

float temperature(float x) {
    return 20.0 + (hot - 20.0) * exp(-(B.x - x) / falloff);
}

// Distance along a ray to the bar (a capsule from A to B), or −1.
float traceBar(Ray r) {
    float t = 0.0;
    for (int i = 0; i < 96; i++) {
        vec3 p = r.origin + r.dir * t;
        vec3 pa = p - A;
        vec3 ba = B - A;
        float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
        float d = length(pa - ba * h) - RADIUS;
        if (d < 1e-4) {
            return t;
        }
        t += d;
        if (t > 40.0) {
            break;
        }
    }
    return -1.0;
}

vec3 barNormal(vec3 p) {
    vec3 ba = B - A;
    float h = clamp(dot(p - A, ba) / dot(ba, ba), 0.0, 1.0);
    return normalize(p - (A + ba * h));
}

// What the polished, oxidised surface reflects, and its own glow.
vec3 shadeBar(vec3 p, vec3 dir) {
    vec3 n = barNormal(p);
    float T = temperature(p.x);
    float film = max(T - 190.0, 0.0) * 0.45;
    // Steel's reflectance (about 55%) from a real index of 6: a metal's index
    // is complex, which this simplifies.
    vec3 R = thinFilm(film, 2.5, 6.0, clamp(-dot(dir, n), 0.0, 1.0));
    // Past ~450 °C the oxide becomes thick, dark, rough scale.
    float scale = smoothstep(430.0, 560.0, T);
    R = mix(R, vec3(0.06), scale);
    vec3 reflected = workshop(reflect(dir, n));
    vec3 light = normalize(vec3(-0.4, 0.8, 0.5));
    float spec = pow(max(dot(reflect(dir, n), light), 0.0), mix(80.0, 6.0, scale));
    vec3 col = R * (reflected + vec3(2.0) * spec);
    if (show == 1) {
        // Temperature as grey: black 20 °C, white at 1600 °C.
        return vec3(T / 1600.0);
    }
    return col + glow(T, 0.7);
}

// The floor: dark concrete, lit faintly by the workshop and warmly by the
// glowing bar (each of a few points along it as a small lamp).
vec3 shadeFloor(vec3 p) {
    vec3 albedo = vec3(0.16, 0.15, 0.14) * (0.8 + 0.4 * noise(p.xz * 3.0));
    vec3 light = vec3(0.04);
    for (int i = 0; i < 8; i++) {
        float x = mix(A.x, B.x, (float(i) + 0.5) / 8.0);
        vec3 q = vec3(x, 0.0, 0.0) - p;
        float d2 = dot(q, q);
        light += glow(temperature(x), 0.7) * (2.0 * PI * RADIUS * 0.55) * max(q.y, 0.0) / (d2 * sqrt(d2)) * 0.015;
    }
    return albedo * light;
}

void main() {
    Ray ray = cameraRay(fragCoord);
    float t = traceBar(ray);
    vec3 col;
    if (t > 0.0) {
        col = shadeBar(ray.origin + ray.dir * t, ray.dir);
    } else if (ray.dir.y < 0.0) {
        float tf = (FLOOR - ray.origin.y) / ray.dir.y;
        col = mix(shadeFloor(ray.origin + ray.dir * tf), workshop(ray.dir), smoothstep(10.0, 30.0, tf));
    } else {
        col = workshop(ray.dir);
    }
    fragColor = vec4(show == 1 && t > 0.0 ? col : finish(col), 1.0);
}
