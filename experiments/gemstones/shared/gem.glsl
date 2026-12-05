// What every gemstone algorithm shares: the camera, a turntable that turns
// the stone slowly, a jeweller's studio of small bright lights, and the
// colour of a wavelength. Listed in each manifest as "../shared/gem.glsl".
//
// The studio is a jeweller's light tent: a bright, even upper half (so the
// light a stone returns upwards is bright), black velvet below (so light
// that leaks out of the bottom shows as dark), eight small spotlights in a
// ring above for sparkle, and the viewer's own head as a dark patch towards
// the camera (in a real stone, the reflections of whoever looks into it
// give much of its contrast). Every algorithm declares `spin`.

const float PI = 3.14159265;
const float EPS = 1e-3;

struct Ray {
    vec3 origin;
    vec3 dir;
};

Ray cameraRay(vec2 pixel) {
    vec2 ndc = pixel / iResolution.xy * 2.0 - 1.0;
    vec4 far = inverseViewProjection * vec4(ndc, 1.0, 1.0);
    return Ray(cameraPosition, normalize(far.xyz / far.w - cameraPosition));
}

// The turntable: the stone turns about the vertical axis by `spin`
// radians a second. Stones are modelled in their own space; rays go in with
// toStone and directions come back out with toWorld.
mat3 turntable() {
    float a = iTime * spin;
    float c = cos(a);
    float s = sin(a);
    return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
}

Ray toStone(Ray r) {
    mat3 m = transpose(turntable());
    return Ray(m * r.origin, m * r.dir);
}

vec3 toWorld(vec3 d) {
    return turntable() * d;
}

// The eight spotlights: directions towards them, in world space.
vec3 spotlight(int i) {
    float azimuth = float(i) * PI / 4.0 + 0.3;
    float elevation = radians(i % 2 == 0 ? 52.0 : 34.0);
    return vec3(cos(elevation) * cos(azimuth), sin(elevation), cos(elevation) * sin(azimuth));
}

const vec3 SPOT = vec3(1.0, 0.96, 0.9);

// The studio seen in a world direction.
vec3 studio(vec3 d) {
    // The tent: brightest overhead, dimmer towards the horizon; velvet below.
    vec3 col = mix(vec3(0.004, 0.004, 0.005), vec3(0.55, 0.56, 0.6), smoothstep(-0.05, 0.25, d.y));
    col += vec3(0.6) * smoothstep(0.6, 0.95, d.y);
    // The spotlights: small discs, very bright.
    for (int i = 0; i < 8; i++) {
        col += SPOT * 60.0 * smoothstep(0.9990, 0.9995, dot(d, spotlight(i)));
    }
    // The viewer's head, towards the camera, blocks the light behind it.
    vec3 towardsViewer = normalize(cameraPosition);
    col *= 1.0 - 0.95 * smoothstep(0.96, 0.985, dot(d, towardsViewer));
    return col;
}

// The colour of one wavelength (nm) in linear sRGB, as in Glass'
// Dispersion: the CIE 1931 colour matching functions (Wyman, Sloan and
// Shirley's fit), in sRGB, clipped at 0 and divided by their average over
// 380–720 nm, so an even mix of every wavelength is white.
float lobe(float x, float mu, float below, float above) {
    float s = x < mu ? below : above;
    float u = (x - mu) / s;
    return exp(-0.5 * u * u);
}

vec3 wavelengthColor(float nm) {
    float X = 1.056 * lobe(nm, 599.8, 37.9, 31.0) + 0.362 * lobe(nm, 442.0, 16.0, 26.7)
        - 0.065 * lobe(nm, 501.1, 20.4, 26.2);
    float Y = 0.821 * lobe(nm, 568.8, 46.9, 40.5) + 0.286 * lobe(nm, 530.9, 16.3, 31.1);
    float Z = 1.217 * lobe(nm, 437.0, 11.8, 36.0) + 0.681 * lobe(nm, 459.0, 26.0, 13.8);
    vec3 rgb = vec3(3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z,
        0.0557 * X - 0.2040 * Y + 1.0570 * Z);
    return max(rgb, 0.0) / vec3(0.51817, 0.33934, 0.32146);
}

float fresnel(float cosi, float eta) {
    float sint2 = eta * eta * (1.0 - cosi * cosi);
    if (sint2 >= 1.0) {
        return 1.0;
    }
    float cost = sqrt(1.0 - sint2);
    float rs = (eta * cosi - cost) / (eta * cosi + cost);
    float rp = (cosi - eta * cost) / (cosi + eta * cost);
    return 0.5 * (rs * rs + rp * rp);
}

float hash12(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}

vec3 finish(vec3 col) {
    col = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);
    return pow(col, vec3(1.0 / 2.2));
}
